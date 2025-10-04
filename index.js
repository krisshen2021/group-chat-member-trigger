import {
    eventSource,
    event_types,
    deactivateSendButtons,
    saveSettingsDebounced,
    activateSendButtons,
} from '../../../../script.js';
import {
    extension_settings,
    getContext,
    renderExtensionTemplateAsync
} from '../../../extensions.js';
import {
    getGroupMembers,
    group_activation_strategy,
    editGroup,
    saveGroupChat,
} from '../../../group-chats.js';
import { executeSlashCommandsWithOptions } from '../../../slash-commands.js';

const MODULE_NAME = 'group-chat-member-trigger';
const SETTINGS_KEY = 'group-chat-member-trigger';
const METADATA_KEY = 'gcmt_original_strategy';

const DEFAULT_SETTINGS = {
    enabled: false,
    userTriggerDelay: 3, // in seconds
    characterTriggerDelay: 10, // in seconds
    firstMemberDelay: 1, // in seconds - delay for the first member when user triggers
};

// Helper to get our settings
function getSettings() {
    return extension_settings[SETTINGS_KEY];
}

// The queue of members to be triggered
let check_members = [];
// A flag to prevent multiple queue processing at the same time
let isProcessingQueue = false;
// An AbortController to interrupt the queue
let queueAbortController = new AbortController();

/**
 * A delay function that can be aborted by a signal.
 * @param {number} ms - The delay in milliseconds.
 * @param {AbortSignal} signal - The abort signal.
 * @returns {Promise<void>}
 */
const delayWithSignal = (ms, signal) => new Promise((resolve, reject) => {
    if (signal.aborted) {
        return reject(new DOMException('Aborted', 'AbortError'));
    }
    const timeout = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
        clearTimeout(timeout);
        reject(new DOMException('Aborted', 'AbortError'));
    });
});

/**
 * Processes the member queue, triggering one member at a time and waiting for their response.
 */
async function processMemberQueue() {
    if (isProcessingQueue) return;

    // This is the start of a new chain. Get a fresh controller.
    if (queueAbortController.signal.aborted) {
        queueAbortController = new AbortController();
    }
    isProcessingQueue = true;
    console.log(`${MODULE_NAME}: Starting to process member queue:`, JSON.stringify(check_members));

    const context = getContext();

    while (check_members.length > 0) {
        if (queueAbortController.signal.aborted) {
            console.log(`${MODULE_NAME}: Queue processing was aborted.`);
            break;
        }

        // 禁用发送按钮，防止用户在生成期间发送新消息
        deactivateSendButtons();

        const settings = getSettings();
        if (!settings.enabled || !context.groupId) {
            console.log(`${MODULE_NAME}: Extension disabled or not in a group chat. Stopping queue.`);
            break;
        }

        const { name, delay } = check_members.shift();
        console.log(`${MODULE_NAME}: Triggering member: ${name}`);

        try {
            if (delay > 0) {
                const delayMs = delay * 1000;
                console.log(`${MODULE_NAME}: Applying delay of ${delay} seconds = ${delayMs} ms before triggering ${name}.`);
                await delayWithSignal(delayMs, queueAbortController.signal);

                // Check again if we're still supposed to process after the delay
                if (queueAbortController.signal.aborted) {
                    console.log(`${MODULE_NAME}: Delay completed but queue was aborted for ${name}.`);
                    break;
                }
                console.log(`${MODULE_NAME}: Delay completed for ${name}. Now triggering...`);
            }
            // The `await=true` is crucial. It pauses this script until the generation is complete.
            // 监听消息渲染完成事件，以便在完成后重新启用按钮
            eventSource.once(event_types.CHARACTER_MESSAGE_RENDERED, activateSendButtons);
            console.log(`${MODULE_NAME}: Executing trigger command for ${name}...`);
            await executeSlashCommandsWithOptions(`/trigger await=true "${name}"`);
            console.log(`${MODULE_NAME}: Trigger command completed for ${name}.`);
        } catch (error) {
            if (error.name === 'AbortError') {
                console.log(`${MODULE_NAME}: Delay was aborted for ${name}.`);
                // The queue is already cleared and a new one is starting.
                break;
            }
            console.error(`${MODULE_NAME}: Error triggering member ${name}:`, error);
            // 如果出错，也要确保重新启用按钮
            activateSendButtons();
            // If one trigger fails, we stop the whole queue to avoid unexpected behavior.
            break;
        }
    }

    console.log(`${MODULE_NAME}: Member queue finished.`);
    // 确保在队列处理结束后，无论因为何种原因（完成、中断、错误），发送按钮都恢复可用
    activateSendButtons();
    isProcessingQueue = false;
}

/**
 * Scans a new message for @mentions and populates the trigger queue.
 * @param {number} messageId The ID of the message that was rendered.
 */
function processMessageForTriggers(messageId) {
    if (!getSettings().enabled) return;

    const context = getContext();
    if (!context.groupId) return; // Only run in group chats

    const message = context.chat[messageId];
    if (!message || message.is_system) return;

    // If a user message comes in, always abort the current queue and start a new sequence from scratch.
    if (message.is_user) {
        if (isProcessingQueue || check_members.length > 0) {
            console.log(`${MODULE_NAME}: User message received. Aborting current queue.`);
            queueAbortController.abort();
            // Create a new controller for the new sequence that will be built.
            queueAbortController = new AbortController();
        }
        // Reset everything for the new sequence.
        check_members = [];
        isProcessingQueue = false;
    } else {
        // For character messages, don't abort the current queue
        // But we still want to process new mentions and add them to the queue
        console.log(`${MODULE_NAME}: Character message received. Processing mentions without interrupting current queue.`);
    }

    const mentionRegex = /[@＠](\w+)/g;
    const allMentionRegex = /[@＠](all|所有人)/gi;

    // Check for @all or @所有人 first
    const allMatches = message.mes.match(allMentionRegex);
    const hasAllMention = allMatches && allMatches.length > 0;

    // Use a Set to automatically handle duplicates within the same message, then convert to array
    const mentions = [...new Set([...message.mes.matchAll(mentionRegex)].map(match => match[1]))];

    const groupMembers = getGroupMembers();
    const memberNames = groupMembers.map(member => member.name);
    const lowerCaseMemberNames = memberNames.map(name => name.toLowerCase());

    const settings = getSettings();
    const delay = message.is_user ? settings.userTriggerDelay : settings.characterTriggerDelay;
    const isNewChain = !isProcessingQueue && check_members.length === 0;

    let newMembersToTrigger = [];

    if (hasAllMention && message.is_user) {
        // Case 3: @all or @所有人 - trigger all enabled members
        const enabledMembers = groupMembers.filter(member => {
            const group = context.groups.find(g => g.id === context.groupId);
            return !group.disabled_members.includes(member.avatar);
        });

        if (enabledMembers.length > 0) {
            // First member uses firstMemberDelay if it's a new chain, others get standard delay
            newMembersToTrigger.push({ name: enabledMembers[0].name, delay: isNewChain ? settings.firstMemberDelay : delay });
            for (let i = 1; i < enabledMembers.length; i++) {
                newMembersToTrigger.push({ name: enabledMembers[i].name, delay: delay });
            }
            console.log(`${MODULE_NAME}: Found @all/@所有人 mention. Triggering all enabled members:`, newMembersToTrigger);
        }
    } else if (mentions.length > 0) {
        // Case 2: Specific @mentions - filter to exclude 'all' and '所有人' from regular mentions
        const validMentions = mentions.filter(mentionName => {
            const lowerName = mentionName.toLowerCase();
            return lowerCaseMemberNames.includes(lowerName) &&
                   lowerName !== 'all' &&
                   mentionName !== '所有人';
        });

        if (validMentions.length > 0) {
            // The very first member of a new chain uses firstMemberDelay when triggered by user.
            newMembersToTrigger.push({ name: validMentions[0], delay: (isNewChain && message.is_user) ? settings.firstMemberDelay : delay });
            // All subsequent members get the standard delay for this trigger type.
            for (let i = 1; i < validMentions.length; i++) {
                newMembersToTrigger.push({ name: validMentions[i], delay: delay });
            }
            console.log(`${MODULE_NAME}: Found valid mentions:`, newMembersToTrigger);
        }
    } else if (message.is_user) {
        // Case 1: No mentions - trigger the last character who spoke
        const lastCharacterMessage = context.chat.slice().reverse().find(msg =>
            !msg.is_user && !msg.is_system && msg.name
        );

        if (lastCharacterMessage) {
            const lastCharacterName = lastCharacterMessage.name;
            // Check if this character is still enabled in the group
            const group = context.groups.find(g => g.id === context.groupId);
            const lastCharacterMember = groupMembers.find(member =>
                member.name === lastCharacterName
            );

            if (lastCharacterMember && !group.disabled_members.includes(lastCharacterMember.avatar)) {
                newMembersToTrigger = [{ name: lastCharacterName, delay: settings.firstMemberDelay }];
                console.log(`${MODULE_NAME}: No mentions found in user message. Triggering last speaker:`, newMembersToTrigger);
            } else {
                // Fallback to random if last speaker is disabled or not found
                const enabledMembers = groupMembers.filter(member => {
                    return !group.disabled_members.includes(member.avatar);
                });

                if (enabledMembers.length > 0) {
                    const randomMember = enabledMembers[Math.floor(Math.random() * enabledMembers.length)];
                    newMembersToTrigger = [{ name: randomMember.name, delay: settings.firstMemberDelay }];
                    console.log(`${MODULE_NAME}: Last speaker not available. Randomly selected:`, newMembersToTrigger);
                }
            }
        } else {
            // No previous character messages, fallback to random
            const enabledMembers = groupMembers.filter(member => {
                const group = context.groups.find(g => g.id === context.groupId);
                return !group.disabled_members.includes(member.avatar);
            });

            if (enabledMembers.length > 0) {
                const randomMember = enabledMembers[Math.floor(Math.random() * enabledMembers.length)];
                newMembersToTrigger = [{ name: randomMember.name, delay: settings.firstMemberDelay }];
                console.log(`${MODULE_NAME}: No previous character messages. Randomly selected:`, newMembersToTrigger);
            }
        }
    }

    if (newMembersToTrigger.length > 0) {
        // Add all new members to the end of the queue, allowing duplicates.
        check_members.push(...newMembersToTrigger);
        console.log(`${MODULE_NAME}: Queue updated. Current queue:`, JSON.stringify(check_members));

        // If the queue is not currently being processed, start it.
        if (!isProcessingQueue) {
            processMemberQueue();
        }
    }
}

/**
 * Sets the group's reply strategy. Stores the original strategy in chat metadata.
 * @param {boolean} forceManual - Whether to force the strategy to manual.
 */
async function setGroupStrategy(forceManual) {
    const context = getContext();
    const group = context.groups.find(g => g.id === context.groupId);
    if (!group) return;

    if (forceManual) {
        // Store the original strategy if it's not already stored
        if (context.chatMetadata[METADATA_KEY] === undefined) {
            context.chatMetadata[METADATA_KEY] = group.activation_strategy;
            await saveGroupChat(context.groupId, false);
        }
        // Set to manual
        group.activation_strategy = group_activation_strategy.MANUAL;
    } else {
        // Restore the original strategy if it was stored
        if (context.chatMetadata[METADATA_KEY] !== undefined) {
            group.activation_strategy = context.chatMetadata[METADATA_KEY];
            delete context.chatMetadata[METADATA_KEY];
        }
    }
    // Save the group settings
    await editGroup(context.groupId, true, false);
}


// Main extension entry point
jQuery(async () => {
    // Load settings
    extension_settings[SETTINGS_KEY] = { ...DEFAULT_SETTINGS, ...(extension_settings[SETTINGS_KEY] || {}) };

    // Create and inject settings UI
    const settingsHtml = await renderExtensionTemplateAsync(`third-party/${MODULE_NAME}`, 'settings');
    $('#extensions_settings').append(settingsHtml);

    // Settings UI event listeners
    const enabledCheckbox = $('#gcmt_enabled');
    enabledCheckbox.prop('checked', getSettings().enabled);
    enabledCheckbox.on('input', function () {
        const isEnabled = $(this).prop('checked');
        getSettings().enabled = isEnabled;
        saveSettingsDebounced();
        setGroupStrategy(isEnabled);
    });

    const delayInput = $('#gcmt_character_trigger_delay');
    delayInput.val(getSettings().characterTriggerDelay);
    delayInput.on('input', function() {
        getSettings().characterTriggerDelay = Number($(this).val());
        saveSettingsDebounced();
    });

    const firstMemberDelayInput = $('#gcmt_first_member_delay');
    firstMemberDelayInput.val(getSettings().firstMemberDelay);
    firstMemberDelayInput.on('input', function() {
        getSettings().firstMemberDelay = Number($(this).val());
        saveSettingsDebounced();
    });

    const userDelayInput = $('#gcmt_user_trigger_delay');
    userDelayInput.val(getSettings().userTriggerDelay);
    userDelayInput.on('input', function() {
        getSettings().userTriggerDelay = Number($(this).val());
        saveSettingsDebounced();
    });

    // App logic event listeners
    eventSource.on(event_types.USER_MESSAGE_RENDERED, (messageId) => processMessageForTriggers(messageId));
    eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, (messageId) => processMessageForTriggers(messageId));

    // When chat changes, reset state and check if we need to apply/revert the group strategy
    eventSource.on(event_types.CHAT_CHANGED, () => {
        check_members = [];
        isProcessingQueue = false;
        queueAbortController.abort(); // Abort any ongoing queue from the previous chat
        queueAbortController = new AbortController();
        const context = getContext();
        if (context.groupId) {
            setGroupStrategy(getSettings().enabled);
        }
    });
});
