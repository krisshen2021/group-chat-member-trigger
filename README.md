# Group Chat Member Trigger

A SillyTavern extension that provides intelligent control over group chat responses using @mentions. Automatically manages conversation flow and prevents response loops in group chats.

English | [简体中文](README_CN.md)

## 🌟 Features

- **@Mention Triggering**: Trigger specific characters by mentioning them with `@character_name`
- **@All Support**: Mention `@all` or `@所有人` to trigger all enabled group members
- **Smart Fallback**: When no one is mentioned, automatically triggers the last speaker
- **Random Selection**: If the last speaker is unavailable, randomly selects an enabled member
- **Queue Management**: Sequential processing of multiple mentions with configurable delays
- **Loop Prevention**: Intelligent delays between character responses to prevent infinite loops
- **Auto-Abort**: Automatically cancels ongoing response queues when user sends a new message
- **Configurable Delays**: Separate delay settings for user triggers and character triggers
- **Strategy Management**: Automatically switches group chat to manual mode and restores original settings when disabled

## 📋 Requirements

- SillyTavern (latest version recommended)
- Group chat functionality
- Slash commands enabled

## 🔧 Installation

1. Copy the entire `group-chat-member-trigger` folder to your SillyTavern extensions directory:
   ```
   SillyTavern/public/scripts/extensions/third-party/
   ```

2. Restart SillyTavern or reload the page

3. The extension will automatically load and appear in the Extensions settings panel

## 💡 Usage

### Basic Usage

1. Enable the extension in **Extensions** → **[Muffin] Group Chat Member Trigger**
2. The extension will automatically take control of group chat reply strategy
3. Use @mentions in your messages to trigger specific characters:

**Trigger a specific character:**
```
@Alice what do you think about this?
```

**Trigger multiple characters:**
```
@Alice @Bob what are your opinions?
```

**Trigger all enabled members:**
```
@all let's discuss this together!
```
or in Chinese:
```
@所有人 我们一起讨论吧！
```

**No mention (trigger last speaker):**
```
That's interesting!
```
The last character who spoke will respond.

### How It Works

1. **User Messages with @mentions**: 
   - Aborts any ongoing response queue
   - Creates a new queue with mentioned characters
   - First character uses `firstMemberDelay`
   - Subsequent characters use `userTriggerDelay`

2. **User Messages without @mentions**:
   - Triggers the last character who spoke
   - Falls back to random selection if last speaker is disabled
   - Uses `firstMemberDelay`

3. **Character Messages with @mentions**:
   - Adds mentioned characters to the existing queue
   - Does not abort ongoing responses
   - Uses `characterTriggerDelay` to prevent loops

4. **Queue Processing**:
   - Processes one character at a time
   - Waits for each character to finish responding
   - Disables send button during generation
   - Re-enables button after completion

## ⚙️ Configuration

Navigate to **Extensions** → **[Muffin] Group Chat Member Trigger** to configure:

### Settings

- **Enable Extension**: Turn the extension on/off
  - When enabled, automatically switches group to manual mode
  - When disabled, restores original group strategy

- **First Member Delay** (default: 1 second)
  - Delay before the first character responds to a user message
  - Minimum: 1 second
  - Use this for a quick initial response

- **User Trigger Delay** (default: 3 seconds)
  - Delay between characters when user mentions multiple members
  - Minimum: 3 seconds
  - Prevents characters from talking over each other

- **Character Trigger Delay** (default: 10 seconds)
  - Delay before a character-triggered response
  - Minimum: 5 seconds
  - Prevents infinite conversation loops between characters

## 🎯 Use Cases

1. **Directed Questions**: Ask specific characters for their input
2. **Group Discussions**: Trigger all members for collective responses
3. **Natural Flow**: Let the last speaker continue the conversation
4. **Loop Prevention**: Prevent characters from endlessly responding to each other
5. **Controlled Pacing**: Manage conversation speed with configurable delays

## 🔍 Technical Details

- **Extension Name**: `group-chat-member-trigger`
- **Version**: 1.0.0
- **Author**: Kris
- **Type**: Group Chat Extension

### Key Features

- **AbortController Integration**: Cancels ongoing queues when user interrupts
- **Strategy Metadata**: Stores original group strategy in chat metadata
- **Sequential Processing**: Ensures one character responds at a time
- **Duplicate Handling**: Allows duplicate mentions for repeated responses
- **Button Management**: Automatically manages send button states
- **Signal-based Delays**: Abortable delays for responsive interruption

### Behavior Details

- Only processes enabled group members
- Ignores system messages
- Case-insensitive @mention matching
- Supports both `@` and `＠` (full-width) symbols
- Automatically restores group settings on chat change

## 🐛 Troubleshooting

### Characters not responding
- Ensure the extension is enabled
- Check that mentioned characters are enabled in the group
- Verify character names match exactly (case-insensitive)

### Characters responding too quickly
- Increase the delay settings
- First Member Delay affects initial responses
- User/Character Trigger Delay affects subsequent responses

### Queue gets stuck
- Send a new user message to abort and restart
- Check browser console for error messages
- Disable and re-enable the extension

### Original group strategy not restored
- The original strategy is stored in chat metadata
- Check if chat was saved properly
- Manually set group strategy if needed

## 📝 Changelog

### Version 1.0.0
- Initial release
- @Mention triggering system
- @all/@所有人 support
- Smart fallback to last speaker
- Configurable delays
- Queue management with abort
- Automatic strategy switching
- Button state management

## 🤝 Contributing

Contributions are welcome! Feel free to:
- Report bugs
- Suggest new features
- Submit pull requests
- Improve documentation

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 👤 Author

**Kris**

## 🙏 Acknowledgments

- SillyTavern development team for the group chat system
- The SillyTavern community for feedback and testing

## 💡 Tips

- Use shorter delays for casual conversations
- Use longer delays for more thoughtful, spaced-out discussions
- Combine with other extensions for enhanced group chat experiences
- Test different delay combinations to find what works for your characters
- Use @all sparingly to avoid overwhelming responses

---

**Note**: This is a third-party extension and is not officially maintained by the SillyTavern team.
