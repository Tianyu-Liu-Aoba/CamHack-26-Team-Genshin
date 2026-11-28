
## The messaging app that allows you to speak like people from the (old) times

The user types in "normal" language to the app, and the app is connected to some AI mode with persona.md to rewrite the sentence.

The user can choose which tone to use, or it can be randomised each day, each hour, (or even each message) etc. 

The UI should follow the material design expressive in general, and background, which might be AI -generated, be hind the text of the messages should represent style from the time and place where famous political or historical figures lived.

### The Actual App

1. It should be a web, and a Android-native app (possibly on windows as well following WinUI3 framework, but this should be a later stage project).
2. The app should support one two one chats, and group chats. In the group chat, people may have different personas,(e.g. Trump, Shakespear and Spider Man are talking together).
3. Tone should be constant with in one conversation unless the user changes deliberately.
4. The tone prompt structure should be open to easter eggs. E.g. Beethoven may play a piece of music in the end. 
5. The user cannot rewrite the message, but can recall the message just in case the AI interpret the message in a wrong way.
6. The message should appear as soon as the message is sent.
7. The server end of the app should be built using Rust (available on this computer) to handle usernames, passwords and etc.
8. Only re-written message is shown in the conversation page; however, the original message is available upon clicking as well.
9. An AI model (currently I am thinking DeepSeek) will be plugged in with API access.