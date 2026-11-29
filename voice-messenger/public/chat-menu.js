const chatMenu = document.querySelector("#chat-context-menu");
const archiveToggle = document.querySelector("#show-archived-chats");
let chatMenuTrigger;
let showingArchivedChats = false;

function chatOrganization(chat) {
  return preferences.chatOrganization?.[chat.id] ?? {};
}

function updateChatOrganization(chat, changes) {
  preferences.chatOrganization = {
    ...preferences.chatOrganization,
    [chat.id]: { ...chatOrganization(chat), ...changes },
  };
  savePreferences();
}

function visibleConversations() {
  return conversations
    .filter((chat) => Boolean(chatOrganization(chat).archived) === showingArchivedChats)
    .sort((left, right) => Number(Boolean(chatOrganization(right).pinned)) - Number(Boolean(chatOrganization(left).pinned)));
}

function closeChatMenu(restoreFocus = false) {
  if (chatMenu.hidden) return;
  chatMenu.hidden = true;
  chatMenuTrigger?.setAttribute("aria-expanded", "false");
  if (restoreFocus) chatMenuTrigger?.focus();
  chatMenuTrigger = null;
}

function openChatMenu(chat, trigger, point) {
  closeChatMenu();
  chatMenuTrigger = trigger;
  trigger.setAttribute("aria-expanded", "true");
  chatMenu.replaceChildren();
  const state = chatOrganization(chat);
  const actions = [
    [state.pinned ? "Unpin chat" : "Pin chat", "↑", () => updateChatOrganization(chat, { pinned: !state.pinned })],
    [state.unread ? "Mark as read" : "Mark as unread", "•", () => updateChatOrganization(chat, { unread: !state.unread })],
    [state.archived ? "Move to inbox" : "Archive chat", "↓", () => archiveChat(chat, !state.archived)],
  ];
  for (const [label, symbol, run] of actions) {
    addChatMenuItem(label, symbol, () => {
      run();
      renderConversations();
      (document.getElementById(trigger.id) ?? archiveToggle).focus();
    });
  }
  addChatMenuItem("Conversation details", "ⓘ", () => {
    if (activeConversation?.id !== chat.id) openConversation(chat);
    showSidebar("details-sidebar");
    document.querySelector("#details-title").focus();
  });
  chatMenu.hidden = false;
  const rect = trigger.getBoundingClientRect();
  const left = point?.x ?? rect.left;
  const top = point?.y ?? rect.bottom;
  chatMenu.style.left = Math.max(8, Math.min(left, innerWidth - chatMenu.offsetWidth - 8)) + "px";
  chatMenu.style.top = Math.max(8, Math.min(top, innerHeight - chatMenu.offsetHeight - 8)) + "px";
  chatMenu.querySelector("button").focus({ preventScroll: true });
}

function addChatMenuItem(label, symbol, run) {
  const item = document.createElement("button");
  item.type = "button";
  item.setAttribute("role", "menuitem");
  item.tabIndex = -1;
  const mark = document.createElement("span");
  mark.className = "chat-menu-symbol";
  mark.setAttribute("aria-hidden", "true");
  mark.textContent = symbol;
  item.append(mark, label);
  item.addEventListener("click", () => {
    closeChatMenu();
    run();
  });
  chatMenu.append(item);
}

function archiveChat(chat, archived) {
  updateChatOrganization(chat, { archived });
  if (activeConversation?.id !== chat.id) return;
  const next = visibleConversations()[0];
  if (next) openConversation(next);
  else clearActiveConversation();
}

function makeChatMenuTrigger(chat) {
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.id = "chat-actions-" + chat.id;
  trigger.className = "chat-menu-trigger";
  trigger.textContent = "⋯";
  trigger.setAttribute("aria-label", "Chat actions for " + (chat.title || "Conversation"));
  trigger.setAttribute("aria-haspopup", "menu");
  trigger.setAttribute("aria-controls", "chat-context-menu");
  trigger.setAttribute("aria-expanded", "false");
  trigger.addEventListener("click", () => {
    if (chatMenuTrigger === trigger) closeChatMenu(true);
    else openChatMenu(chat, trigger);
  });
  return trigger;
}

chatMenu.addEventListener("keydown", (event) => {
  if (event.key === "Escape" || event.key === "Tab") {
    if (event.key === "Escape") event.preventDefault();
    closeChatMenu(true);
    return;
  }
  const items = [...chatMenu.querySelectorAll("button")];
  const position = items.indexOf(document.activeElement);
  const index = {
    ArrowDown: (position + 1) % items.length,
    ArrowUp: (position + items.length - 1) % items.length,
    Home: 0,
    End: items.length - 1,
  }[event.key];
  if (!Number.isInteger(index)) return;
  event.preventDefault();
  items[index].focus();
});

document.addEventListener("pointerdown", (event) => {
  if (!chatMenu.contains(event.target) && !chatMenuTrigger?.contains(event.target)) closeChatMenu();
});
window.addEventListener("resize", () => closeChatMenu(true));
archiveToggle.addEventListener("click", () => {
  showingArchivedChats = !showingArchivedChats;
  renderConversations();
});
