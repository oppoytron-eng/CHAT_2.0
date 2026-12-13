import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import {
  Activity, ArrowDown, Bell, Check, ChevronLeft, ChevronRight, FileDown, Hash,
  Inbox, LogOut, MessageCircle, MessageSquare, Plus,
  Search, Send, Shield, ShieldBan, ShieldCheck, Trash2,
  UserMinus, UserPlus, Users, X, Zap
} from "lucide-react";
import "./App.css";

const SERVER_URL = "http://127.0.0.1:3001";

const demoUsers = ["Alex Morgan", "Sarah Chen", "Noah Williams", "Emma Davis", "Lucas Martin", "Mia Johnson"];
const demoGroups = [
  { name: "Général", is_private: false, creator: "Alex" },
  { name: "Équipe produit", is_private: true, creator: "Alex" },
  { name: "Design & UX", is_private: false, creator: "Sarah" },
  { name: "Développement", is_private: true, creator: "Alex" }
];

const initialDemoMessages = [
  { sender: "Alex", message: "Bienvenue dans l'espace de discussion ! 👋", time: "09:32" },
  { sender: "Sarah", message: "Bonjour tout le monde, ravie de vous retrouver ici.", time: "09:34" },
  { sender: "Noah", message: "On peut partager les dernières avancées du projet dans ce groupe.", time: "09:36" },
  { sender: "Alex", message: "Exactement. J'ai ajouté les ressources dans le fil.", time: "09:38" }
];

function initials(name = "") {
  return name.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("") || "?";
}

function timeLabel(value) {
  if (!value) return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function Avatar({ name, size = "md", online = false }) {
  const palette = ["#dce9f6", "#f6dfd8", "#e3ead7", "#e9def4", "#f4e8c9", "#d8ece8"];
  const hash = Array.from(String(name || "?")).reduce((total, character) => total + character.charCodeAt(0), 0);
  const background = palette[hash % palette.length];
  return (
    <span className={`avatar avatar-${size}`} title={name} style={{ "--avatar-bg": background }}>
      {initials(name)}
      {online && <i className="avatar-presence" />}
    </span>
  );
}

function App() {
  const socketRef = useRef(null);
  const listRef = useRef(null);
  const stickRef = useRef(true);
  const toastTimerRef = useRef(null);
  const toastExitRef = useRef(null);
  const historyTimerRef = useRef(null);
  const followRef = useRef(false);
  const [connected, setConnected] = useState(false);
  const [connectionChecked, setConnectionChecked] = useState(false);
  const [currentUser, setCurrentUser] = useState("");
  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({ username: "", password: "" });
  const [authError, setAuthError] = useState("");
  const [activeTab, setActiveTab] = useState("groups");
  const [activeChat, setActiveChat] = useState({ type: "group", name: "Général" });
  const [messageInput, setMessageInput] = useState("");
  const [search, setSearch] = useState("");
  const [users, setUsers] = useState(demoUsers);
  const [groups, setGroups] = useState(demoGroups);
  const [invitations, setInvitations] = useState([
    { group_name: "Communauté créative", inviter: "Sarah", created_at: new Date().toISOString() }
  ]);
  const [messagesByChat, setMessagesByChat] = useState({ "group:Général": initialDemoMessages });
  const [members, setMembers] = useState(["Alex", "Sarah", "Noah", "Emma"]);
  const [auditStates, setAuditStates] = useState([
    { event: "Alex a créé le groupe", time: new Date().toISOString() },
    { event: "Sarah a rejoint le groupe", time: new Date().toISOString() }
  ]);
  const [toast, setToast] = useState(null);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [newGroup, setNewGroup] = useState({ name: "", visibility: "public" });
  const [sessionName, setSessionName] = useState("Session principale");
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);
  const [inviteTarget, setInviteTarget] = useState("");
  const [unbanTarget, setUnbanTarget] = useState("");
  const [showInvite, setShowInvite] = useState(false);
  const [rightPanel, setRightPanel] = useState("members");
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [authPending, setAuthPending] = useState(false);
  const [unseen, setUnseen] = useState(false);

  const isDemo = !connected;
  const activeGroup = groups.find((group) => group.name === activeChat.name);
  const isGroupOwner = activeChat.type === "group" && activeGroup?.creator === currentUser;
  const chatKey = `${activeChat.type}:${activeChat.name}`;
  const messages = messagesByChat[chatKey] || [];

  const notify = useCallback((message, type = "info") => {
    window.clearTimeout(toastTimerRef.current);
    window.clearTimeout(toastExitRef.current);
    setToast({ message, type, id: Date.now(), closing: false });
    toastTimerRef.current = window.setTimeout(() => {
      setToast((current) => (current ? { ...current, closing: true } : null));
      toastExitRef.current = window.setTimeout(() => setToast(null), 200);
    }, 3400);
  }, []);

  const emitCommand = useCallback((payload) => {
    if (socketRef.current?.connected) {
      socketRef.current.emit("chat-command", payload);
      return true;
    }
    return false;
  }, []);

  const appendMessage = useCallback((key, message) => {
    setMessagesByChat((previous) => ({
      ...previous,
      [key]: [...(previous[key] || []), message]
    }));
  }, []);

  const handleChatEvent = useCallback((msg) => {
    if (!msg || typeof msg !== "object") return;
    switch (msg.type) {
      case "auth-ok":
        setAuthPending(false);
        if (msg.action === "login" || msg.action === "register") {
          const username = msg.username || authForm.username.trim();
          setCurrentUser(username);
          setAuthError("");
          notify(msg.action === "register" ? "Compte créé avec succès." : "Connexion réussie.", "success");
        }
        break;
      case "error":
        setAuthPending(false);
        setAuthError(msg.message || "Une erreur est survenue.");
        notify(msg.message || "Une erreur est survenue.", "error");
        break;
      case "list-response":
        setUsers(Array.isArray(msg.users) ? msg.users : []);
        break;
      case "send":
        if (msg.sender && msg.to) {
          const other = msg.sender === currentUser ? msg.to : msg.sender;
          appendMessage(`user:${other}`, {
            sender: msg.sender, message: msg.message, time: new Date().toISOString()
          });
        }
        break;
      case "history-response":
        window.clearTimeout(historyTimerRef.current);
        setHistoryLoading(false);
        setMessagesByChat((previous) => ({
          ...previous,
          [`user:${msg.withUser}`]: Array.isArray(msg.messages) ? msg.messages : []
        }));
        break;
      case "broadcast":
        appendMessage("group:Global", {
          sender: msg.sender, message: msg.message, time: new Date().toISOString()
        });
        break;
      case "groups-response":
        if (Array.isArray(msg.rawGroups)) setGroups(msg.rawGroups);
        else if (Array.isArray(msg.groups)) {
          setGroups(msg.groups.map((group) => typeof group === "string"
            ? { name: group, is_private: false, creator: "" }
            : group));
        }
        break;
      case "group-broadcast":
        appendMessage(`group:${msg.group}`, {
          sender: msg.sender, message: msg.message, time: new Date().toISOString()
        });
        break;
      case "messages-response":
        window.clearTimeout(historyTimerRef.current);
        setHistoryLoading(false);
        setMessagesByChat((previous) => ({
          ...previous,
          [`group:${msg.group}`]: Array.isArray(msg.messages) ? msg.messages : []
        }));
        break;
      case "members-response":
        setMembers(Array.isArray(msg.members) ? msg.members : []);
        break;
      case "invitations-response":
        setInvitations(Array.isArray(msg.invitations) ? msg.invitations : []);
        break;
      case "states-response":
        setAuditStates(Array.isArray(msg.states) ? msg.states : []);
        break;
      case "session-data": {
        const blob = new Blob([JSON.stringify(msg.snapshot, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `session-${msg.sessionName || "export"}.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        notify("Export de session téléchargé.", "success");
        break;
      }
      default:
        break;
    }
  }, [appendMessage, authForm.username, currentUser, notify]);

  // Le gestionnaire est lu via une ref : le socket n'est créé qu'une seule fois
  // et n'est plus recréé à chaque frappe ou à chaque connexion.
  const handlerRef = useRef(handleChatEvent);
  useEffect(() => { handlerRef.current = handleChatEvent; });

  useEffect(() => {
    const socket = io(SERVER_URL, {
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      timeout: 2500,
      transports: ["websocket", "polling"]
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      setConnected(true);
      setConnectionChecked(true);
      notify("Connecté au serveur.", "success");
    });
    socket.on("disconnect", () => {
      setConnected(false);
      setConnectionChecked(true);
      notify("Serveur indisponible. Mode démo hors-ligne activé.", "info");
    });
    socket.on("connect_error", () => {
      setConnected(false);
      setConnectionChecked(true);
    });
    socket.on("chat-event", (msg) => handlerRef.current(msg));
    socket.on("server-notify-join", (msg) => notify(msg?.message || "Un utilisateur a rejoint.", "info"));
    socket.on("server-notify-leave", (msg) => notify(msg?.message || "Un utilisateur est parti.", "info"));
    socket.on("group-notify", (msg) => notify(`${msg?.group ? `${msg.group} · ` : ""}${msg?.message || "Notification de groupe"}`, "info"));
    socket.on("error", (msg) => notify(msg?.message || "Erreur serveur.", "error"));

    return () => {
      window.clearTimeout(toastTimerRef.current);
      window.clearTimeout(toastExitRef.current);
      window.clearTimeout(historyTimerRef.current);
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [notify]);

  useEffect(() => {
    if (!currentUser || !connected) return;
    emitCommand({ type: "list", sender: currentUser });
    emitCommand({ type: "groups", sender: currentUser });
    emitCommand({ type: "invitations", sender: currentUser });
  }, [currentUser, connected, emitCommand]);

  useEffect(() => {
    stickRef.current = true;
    setUnseen(false);
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "instant" });
  }, [chatKey, currentUser]);

  useEffect(() => {
    const el = listRef.current;
    if (!el || messages.length === 0) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 200;
    if (stickRef.current || followRef.current || nearBottom) {
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollTo({ top: el.scrollHeight, behavior: stickRef.current || calm ? "instant" : "smooth" });
      stickRef.current = false;
      followRef.current = false;
      setUnseen(false);
    } else if (messages[messages.length - 1]?.sender !== currentUser) {
      setUnseen(true);
    }
  }, [messages.length]);

  const handleScroll = () => {
    const el = listRef.current;
    if (el && unseen && el.scrollHeight - el.scrollTop - el.clientHeight < 80) setUnseen(false);
  };

  const jumpToLatest = () => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    setUnseen(false);
  };

  useEffect(() => {
    if (!currentUser || !connected) return;
    setHistoryLoading(true);
    window.clearTimeout(historyTimerRef.current);
    historyTimerRef.current = window.setTimeout(() => setHistoryLoading(false), 2500);
    if (activeChat.type === "group") {
      emitCommand({ type: "messages", sender: currentUser, group: activeChat.name });
      emitCommand({ type: "members", sender: currentUser, group: activeChat.name });
      emitCommand({ type: "states", sender: currentUser, group: activeChat.name });
    } else {
      emitCommand({ type: "history", sender: currentUser, withUser: activeChat.name });
    }
  }, [activeChat, currentUser, connected, emitCommand]);

  const enterDemo = (username) => {
    const cleanName = username.trim() || "Alex";
    setCurrentUser(cleanName);
    setAuthError("");
    notify("Mode démo activé : les échanges sont simulés localement.", "info");
  };

  const submitAuth = (event) => {
    event.preventDefault();
    const username = authForm.username.trim();
    if (!username || !authForm.password) {
      setAuthError("Renseigne ton identifiant et ton mot de passe.");
      return;
    }
    if (!connected) {
      enterDemo(username);
      return;
    }
    setAuthPending(true);
    window.setTimeout(() => setAuthPending(false), 6000);
    emitCommand({
      type: authMode === "login" ? "login" : "register",
      username,
      password: authForm.password
    });
  };

  const selectChat = (type, name) => {
    setActiveChat({ type, name });
    setShowMobileMenu(false);
  };

  const sendMessage = (event) => {
    event.preventDefault();
    const message = messageInput.trim();
    if (!message || !currentUser) return;
    if (activeChat.type === "user") {
      if (connected) emitCommand({ type: "send", sender: currentUser, to: activeChat.name, message });
      else appendMessage(chatKey, { sender: currentUser, message, time: new Date().toISOString() });
    } else if (activeChat.name === "Global") {
      if (connected) emitCommand({ type: "broadcast", sender: currentUser, message });
      else appendMessage(chatKey, { sender: currentUser, message, time: new Date().toISOString() });
    } else {
      if (connected) emitCommand({ type: "bg", sender: currentUser, group: activeChat.name, message });
      else appendMessage(chatKey, { sender: currentUser, message, time: new Date().toISOString() });
    }
    followRef.current = true;
    setMessageInput("");
  };

  const createGroup = (event) => {
    event.preventDefault();
    const name = newGroup.name.trim();
    if (!name) return;
    if (connected) emitCommand({ type: "cg", sender: currentUser, group: name, visibility: newGroup.visibility });
    else {
      setGroups((previous) => [...previous, { name, is_private: newGroup.visibility === "private", creator: currentUser }]);
      setMembers([currentUser]);
      notify(`Groupe « ${name} » créé.`, "success");
    }
    setNewGroup({ name: "", visibility: "public" });
    setShowCreateGroup(false);
    selectChat("group", name);
  };

  const joinGroup = (name) => {
    if (connected) emitCommand({ type: "j", sender: currentUser, group: name });
    else notify(`Demande de rejoindre « ${name} » simulée.`, "success");
    selectChat("group", name);
  };

  const leaveGroup = () => {
    if (activeChat.type !== "group") return;
    if (connected) emitCommand({ type: "leave", sender: currentUser, group: activeChat.name });
    else notify(`Tu as quitté « ${activeChat.name} ».`, "success");
    const fallback = groups.find((group) => group.name !== activeChat.name)?.name || "Global";
    selectChat("group", fallback);
  };

  const inviteUser = (event) => {
    event.preventDefault();
    if (!inviteTarget || activeChat.type !== "group") return;
    if (connected) emitCommand({ type: "invite", sender: currentUser, group: activeChat.name, target: inviteTarget });
    else notify(`Invitation envoyée à ${inviteTarget} (démo).`, "success");
    setInviteTarget("");
    setShowInvite(false);
  };

  const invitationAction = (groupName, accepted) => {
    if (connected) emitCommand({ type: accepted ? "accept" : "decline", sender: currentUser, group: groupName });
    else {
      setInvitations((previous) => previous.filter((invitation) => invitation.group_name !== groupName));
      if (accepted) {
        setGroups((previous) => previous.some((group) => group.name === groupName)
          ? previous : [...previous, { name: groupName, is_private: true, creator: "" }]);
        notify(`Invitation acceptée : ${groupName}.`, "success");
      } else notify("Invitation refusée.", "info");
    }
  };

  const moderate = (type, target) => {
    if (!isGroupOwner) return;
    emitCommand({ type, sender: currentUser, group: activeChat.name, target });
    if (!connected) notify(`${type === "kick" ? "Exclusion" : type === "ban" ? "Bannissement" : "Débannissement"} simulé pour ${target}.`, "success");
  };

  const saveSession = () => {
    if (connected) emitCommand({ type: "session-save", sender: currentUser, sessionName });
    else notify(`Session « ${sessionName} » sauvegardée localement (démo).`, "success");
    setSessionMenuOpen(false);
  };

  const deleteSession = () => {
    if (connected) emitCommand({ type: "session-delete", sender: currentUser, sessionName });
    else notify(`Session « ${sessionName} » supprimée (démo).`, "success");
    setSessionMenuOpen(false);
  };

  const downloadSession = () => {
    if (connected) emitCommand({ type: "session-download", sender: currentUser, sessionName });
    else {
      const snapshot = { sessionName, user: currentUser, groups, invitations, messages: messagesByChat, exportedAt: new Date().toISOString() };
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `session-${sessionName}.json`;
      link.click();
      URL.revokeObjectURL(url);
      notify("Export de session téléchargé.", "success");
    }
    setSessionMenuOpen(false);
  };

  const logout = () => {
    if (connected) emitCommand({ type: "quit", sender: currentUser });
    setCurrentUser("");
    setMessageInput("");
    notify("Session terminée.", "info");
  };

  const filteredUsers = useMemo(() => users.filter((user) =>
    String(user).toLowerCase().includes(search.toLowerCase()) && user !== currentUser
  ), [users, search, currentUser]);

  const filteredGroups = useMemo(() => groups.filter((group) =>
    group.name.toLowerCase().includes(search.toLowerCase())
  ), [groups, search]);

  if (!currentUser) {
    return (
      <>
        <AmbientBackground />
        <main className="auth-page">
        <section className="auth-card">
          <div className="brand brand-auth"><span className="brand-mark"><MessageCircle size={20} /></span><span>connect<span className="brand-accent">ly</span></span></div>
          <h1>{authMode === "login" ? "Content de te revoir." : "Crée ton espace."}</h1>
          <p className="auth-subtitle">{authMode === "login" ? "Connecte-toi pour retrouver ton équipe et poursuivre la conversation." : "Choisis un nom d'utilisateur et un mot de passe pour rejoindre la conversation."}</p>
          <form className="auth-form" onSubmit={submitAuth}>
            <label>Nom d'utilisateur<input autoComplete="username" value={authForm.username} onChange={(event) => setAuthForm({ ...authForm, username: event.target.value })} placeholder="Nom d'utilisateur" /></label>
            <label>Mot de passe<input type="password" autoComplete={authMode === "login" ? "current-password" : "new-password"} value={authForm.password} onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })} placeholder="Mot de passe" /></label>
            {authError && <div className="auth-error" key={authError} role="alert">{authError}</div>}
            <button className="primary-button auth-submit" type="submit" disabled={authPending} aria-busy={authPending}>{authPending ? <><span className="spinner" aria-hidden="true" /> Connexion…</> : authMode === "login" ? "Se connecter" : "Créer mon compte"}</button>
          </form>
          <div className="auth-switch">{authMode === "login" ? "Pas encore de compte ?" : "Tu as déjà un compte ?"} <button type="button" onClick={() => { setAuthMode(authMode === "login" ? "register" : "login"); setAuthError(""); }}>{authMode === "login" ? "S'inscrire" : "Se connecter"}</button></div>
          <button className="demo-button" type="button" onClick={() => enterDemo(authForm.username || "Alex")}>Explorer la démo <Zap size={16} /></button>
          <div className="auth-footer"><span className={`status-dot ${connected ? "online" : "offline"}`} />{connected ? "Serveur disponible" : connectionChecked ? "Serveur hors ligne" : "Connexion au serveur…"}</div>
        </section>
        {toast && <Toast key={toast.id} toast={toast} />}
        </main>
      </>
    );
  }

  const memberName = (member) => typeof member === "string" ? member : member.username || member.name;
  const isDetailsOpen = rightPanel !== "closed";

  return (
    <>
    <AmbientBackground />
    <div className={`app-shell ${showMobileMenu ? "mobile-list-open" : ""}`}>
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Connectly, accueil"><span className="brand-mark"><MessageCircle size={19} /></span><span>connect<span className="brand-accent">ly</span></span></a>
        <div className="global-search"><Search size={17} /><input aria-label="Rechercher" placeholder="Rechercher" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
        <div className="topbar-actions">
          <span className={`connection-state ${connected ? "online" : "offline"}`} title={connected ? "Connecté au serveur" : "Mode démo hors ligne"} aria-label={connected ? "Connecté au serveur" : "Mode démo hors ligne"} />
          <button className="icon-button bell-button" type="button" title="Invitations" aria-label={invitations.length ? `Invitations (${invitations.length})` : "Invitations"} onClick={() => setActiveTab("invitations")}><Bell size={19} />{invitations.length > 0 && <span className="bell-dot" />}</button>
          <div className="profile-menu-wrap">
            <button className="profile-trigger" type="button" aria-label="Ouvrir les options du compte" aria-expanded={sessionMenuOpen} onClick={() => setSessionMenuOpen(!sessionMenuOpen)}><Avatar name={currentUser} size="md" /></button>
            {sessionMenuOpen && <div className="profile-menu">
              <div className="profile-menu-heading"><strong>{currentUser}</strong><span>{connected ? "Connecté" : "Hors ligne"}</span></div>
              <label className="session-label">Session<input aria-label="Nom de la session" value={sessionName} onChange={(event) => setSessionName(event.target.value)} /></label>
              <button type="button" onClick={saveSession}><Check size={16} /> Sauvegarder la session</button>
              <button type="button" onClick={downloadSession}><FileDown size={16} /> Télécharger la session</button>
              <button type="button" onClick={deleteSession}><Trash2 size={16} /> Supprimer la session</button>
              <button type="button" className="logout-action" onClick={logout}><LogOut size={16} /> Se déconnecter</button>
            </div>}
          </div>
        </div>
      </header>

      <div className="workspace">
        <aside className={`sidebar ${showMobileMenu ? "sidebar-open" : ""}`} aria-label="Navigation des conversations">
          <div className="sidebar-heading"><h1>Messages</h1><button className="icon-button" type="button" title="Créer un groupe" aria-label="Créer un groupe" onClick={() => setShowCreateGroup(true)}><Plus size={19} /></button></div>
          <nav className="sidebar-tabs" aria-label="Types de conversations">
            <button className={activeTab === "groups" ? "active" : ""} type="button" onClick={() => setActiveTab("groups")}>Groupes</button>
            <button className={activeTab === "people" ? "active" : ""} type="button" onClick={() => setActiveTab("people")}>Personnes</button>
            <button className={activeTab === "invitations" ? "active" : ""} type="button" onClick={() => setActiveTab("invitations")}>Invitations{invitations.length > 0 && <span className="tab-count">{invitations.length}</span>}</button>
          </nav>

          <div className="sidebar-content">
            {activeTab === "groups" && <>
              <div className="list-heading"><span>Groupes</span><button type="button" onClick={() => setShowCreateGroup(true)}><Plus size={16} /> Nouveau</button></div>
              <div className="group-gallery">
                <button className={`group-discovery-card group-card-global ${activeChat.type === "group" && activeChat.name === "Global" ? "is-active" : ""}`} type="button" onClick={() => selectChat("group", "Global")} aria-label="Ouvrir Discussion générale" style={{ "--i": 0 }}>
                  <span className="group-card-cover group-cover-global">
                    <span className="group-cover-art"><MessageSquare size={22} strokeWidth={1.8} /></span>
                    
                  </span>
                  <span className="group-card-body">
                    <span className="group-card-type">Conversation ouverte</span><span className="group-card-title-row"><span className="group-card-title">Discussion générale</span><ChevronRight size={17} /></span>
                    <span className="group-card-meta">Le fil commun de la communauté</span>
                  </span>
                </button>
                {filteredGroups.map((group, index) => <button key={group.name} className={`group-discovery-card ${activeChat.type === "group" && activeChat.name === group.name ? "is-active" : ""}`} type="button" onClick={() => selectChat("group", group.name)} aria-label={`Ouvrir le groupe ${group.name}`} style={{ "--i": Math.min(index + 1, 8) }}>
                  <span className={`group-card-cover group-cover-tone-${index % 4}`}>
                    <span className="group-cover-art"><Hash size={22} strokeWidth={1.8} /></span>
                    
                    <span className="group-cover-privacy">{group.is_private ? <Shield size={15} /> : <Users size={15} />}</span>
                  </span>
                  <span className="group-card-body">
                    <span className="group-card-type">{group.is_private ? "Groupe privé" : "Groupe public"}</span><span className="group-card-title-row"><span className="group-card-title">{group.name}</span><ChevronRight size={17} /></span>
                    {group.creator && <span className="group-card-meta">Créé par {group.creator}</span>}
                  </span>
                </button>)}
                {filteredGroups.length === 0 && <div className="group-empty-note">Aucun groupe ne correspond à ta recherche.</div>}
              </div>
            </>}
            {activeTab === "people" && <>
              <div className="list-heading"><span>Personnes</span><span className="list-meta">{filteredUsers.length}</span></div>
              {filteredUsers.map((user) => <button key={user} className={`nav-item person-item ${activeChat.type === "user" && activeChat.name === user ? "selected" : ""}`} type="button" onClick={() => selectChat("user", user)}><Avatar name={user} size="md" online={connected} /><span className="nav-copy"><strong>{user}</strong></span><span className={`presence-dot ${connected ? "online" : "offline"}`} title={connected ? "En ligne" : "Hors ligne"} /></button>)}
            </>}
            {activeTab === "invitations" && <>
              <div className="list-heading"><span>Invitations</span><span className="list-meta">{invitations.length}</span></div>
              {invitations.length === 0 ? <EmptyState icon={<Inbox size={23} />} title="Aucune invitation" text="" /> : invitations.map((invitation) => <div className="invitation-card" key={invitation.group_name}><div className="invitation-card-top"><span className="nav-icon"><Users size={18} /></span><div><strong>{invitation.group_name}</strong><span>Invité par {invitation.inviter}</span></div></div><div className="invitation-actions"><button type="button" onClick={() => invitationAction(invitation.group_name, true)}><Check size={16} /> Accepter</button><button type="button" onClick={() => invitationAction(invitation.group_name, false)} aria-label={`Refuser l'invitation à ${invitation.group_name}`}><X size={16} /></button></div></div>)}
            </>}
          </div>

          <div className="sidebar-bottom"><Avatar name={currentUser} size="md" online={connected} /><div className="sidebar-user-copy"><strong>{currentUser}</strong><span><i className={`presence-dot ${connected ? "online" : "offline"}`} /> {connected ? "En ligne" : "Hors ligne"}</span></div><button className="icon-button" type="button" aria-label="Déconnexion" onClick={logout}><LogOut size={17} /></button></div>
        </aside>

        <main className="chat-panel">
          <div className="chat-header">
            <button className="back-button icon-button" type="button" aria-label="Retour à la liste" onClick={() => setShowMobileMenu(true)}><ChevronLeft size={20} /></button>
            <div className="chat-heading-copy"><div className="chat-title-line"><h2>{activeChat.name === "Global" ? "Discussion générale" : activeChat.name}</h2>{activeGroup?.is_private && <span className="private-indicator" title="Salon privé" aria-label="Salon privé"><Shield size={15} /></span>}</div>
              {activeChat.type === "group" ? <div className="chat-members-line"><div className="avatar-stack">{members.slice(0, 3).map((member, index) => <Avatar key={`${memberName(member)}-${index}`} name={memberName(member)} size="sm" />)}{members.length > 3 && <span className="avatar-overflow">+{members.length - 3}</span>}</div><span className="member-count">{members.length} {members.length > 1 ? "membres" : "membre"}</span></div> : <div className="chat-members-line"><span className={`presence-dot ${connected ? "online" : "offline"}`} /> {connected ? "Connecté" : "Hors ligne"}</div>}
            </div>
            <button className={`details-toggle ${isDetailsOpen ? "active" : ""}`} type="button" aria-label={isDetailsOpen ? "Masquer les détails" : "Afficher les détails"} aria-expanded={isDetailsOpen} onClick={() => setRightPanel(isDetailsOpen ? "closed" : "members")}><Users size={19} /></button>
          </div>

          <section className="messages-area" ref={listRef} onScroll={handleScroll} role="log" aria-live="polite" aria-relevant="additions text" aria-label="Messages de la conversation">
            <div className="day-divider"><span /> <small>Aujourd'hui</small> <span /></div>
            {historyLoading && messages.length === 0 ? <MessageSkeleton /> : messages.length === 0 ? <EmptyState icon={<MessageSquare size={24} />} title="Aucun message pour le moment" text="" /> : <div className="message-list">{messages.map((message, index) => {
              const own = message.sender === currentUser;
              const previous = messages[index - 1];
              const grouped = previous?.sender === message.sender;
              return <div className={`message-row ${own ? "own-message" : ""} ${grouped ? "message-grouped" : ""}`} key={`${message.sender}-${index}-${message.time || ""}`}>
                {!own && !grouped && <Avatar name={message.sender} size="md" />}
                {!own && grouped && <span className="avatar-spacer" />}
                <div className="message-content">{!grouped && <div className="message-meta"><strong>{message.sender}</strong></div>}<div className="message-bubble">{message.message}</div><time className="message-time">{timeLabel(message.time)}</time></div>
              </div>;
            })}</div>}
          </section>

          {unseen && <button className="jump-button" type="button" onClick={jumpToLatest}><ArrowDown size={16} /> Nouveaux messages</button>}
          <div className="composer-wrap"><form className="composer" onSubmit={sendMessage}>
            <textarea value={messageInput} onChange={(event) => setMessageInput(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); sendMessage(event); } }} placeholder="Écrire un message…" rows={1} aria-label="Écrire un message" />
            <button className="send-button" type="submit" aria-label="Envoyer le message" disabled={!messageInput.trim()}><Send size={18} /></button>
          </form></div>
        </main>

        <aside className={`details-panel ${isDetailsOpen ? "details-open" : ""}`} aria-label="Détails de la conversation">
          <div className="details-header"><h2>Détails</h2><button className="icon-button details-close" type="button" aria-label="Fermer les détails" onClick={() => setRightPanel("closed")}><X size={18} /></button></div>
          {activeChat.type === "group" ? <>
            <div className="details-group-card"><div className="details-group-symbol"><Hash size={21} /></div><div><h3>{activeChat.name}</h3>{activeGroup?.is_private && <span className="private-caption"><Shield size={14} /> Privé</span>}</div></div>
            <div className="details-tabs"><button className={rightPanel === "members" ? "active" : ""} type="button" onClick={() => setRightPanel("members")}>Membres</button><button className={rightPanel === "activity" ? "active" : ""} type="button" onClick={() => setRightPanel("activity")}>Activité</button></div>
            {rightPanel === "members" && <div className="details-section"><div className="details-section-title"><strong>Membres</strong><span>{members.length}</span></div>{members.map((member, index) => <div className="member-row" key={`${memberName(member)}-${index}`}><Avatar name={memberName(member)} size="md" online={connected} /><div className="member-info"><strong>{memberName(member)}</strong>{memberName(member) === activeGroup?.creator && <span className="admin-badge">Administrateur</span>}</div>{isGroupOwner && memberName(member) !== currentUser && <div className="member-menu"><button type="button" aria-label={`Exclure ${memberName(member)}`} title="Exclure" onClick={() => moderate("kick", memberName(member))}><UserMinus size={16} /></button><button type="button" aria-label={`Bannir ${memberName(member)}`} title="Bannir" onClick={() => moderate("ban", memberName(member))}><ShieldBan size={16} /></button></div>}</div>)}<button className="outline-action" type="button" onClick={() => setShowInvite(true)}><UserPlus size={17} /> Inviter</button></div>}
            {rightPanel === "activity" && <div className="details-section"><div className="details-section-title"><strong>Journal d'activité</strong><Activity size={17} /></div>{auditStates.length === 0 ? <p className="muted-copy">Aucune activité enregistrée.</p> : auditStates.map((state, index) => <div className="audit-row" key={index}><span className="audit-dot" /><div><p>{state.event}</p><time>{timeLabel(state.time)}</time></div></div>)}</div>}
            <div className="details-bottom-actions">{isGroupOwner && <><form className="unban-form" onSubmit={(event) => { event.preventDefault(); if (!unbanTarget.trim()) return; moderate("unban", unbanTarget.trim()); setUnbanTarget(""); }}><input aria-label="Utilisateur à débannir" value={unbanTarget} onChange={(event) => setUnbanTarget(event.target.value)} placeholder="Nom à débannir" /><button type="submit" disabled={!unbanTarget.trim()} title="Débannir" aria-label="Débannir"><ShieldCheck size={16} /></button></form></>}<button className="leave-button" type="button" onClick={leaveGroup}><LogOut size={16} /> Quitter le groupe</button></div>
          </> : <div className="direct-details"><Avatar name={activeChat.name} size="xl" online={connected} /><h3>{activeChat.name}</h3><span className="online-text"><i className={`presence-dot ${connected ? "online" : "offline"}`} /> {connected ? "En ligne" : "Hors ligne"}</span></div>}
        </aside>
      </div>

      {showCreateGroup && <Modal title="Créer un groupe" onClose={() => setShowCreateGroup(false)}><form className="modal-form" onSubmit={createGroup}><label>Nom du groupe<input autoFocus value={newGroup.name} onChange={(event) => setNewGroup({ ...newGroup, name: event.target.value })} placeholder="Nom du groupe" /></label><label>Visibilité<select value={newGroup.visibility} onChange={(event) => setNewGroup({ ...newGroup, visibility: event.target.value })}><option value="public">Public</option><option value="private">Privé</option></select></label><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setShowCreateGroup(false)}>Annuler</button><button type="submit" className="primary-button">Créer le groupe</button></div></form></Modal>}
      {showInvite && <Modal title="Inviter un membre" onClose={() => setShowInvite(false)}><form className="modal-form" onSubmit={inviteUser}><label>Utilisateur<select value={inviteTarget} onChange={(event) => setInviteTarget(event.target.value)}><option value="">Choisir un utilisateur</option>{users.filter((user) => user !== currentUser).map((user) => <option key={user} value={user}>{user}</option>)}</select></label><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setShowInvite(false)}>Annuler</button><button type="submit" className="primary-button" disabled={!inviteTarget}>Envoyer l'invitation</button></div></form></Modal>}
      {toast && <Toast key={toast.id} toast={toast} />}
    </div>
    </>
  );
}

function EmptyState({ icon, title, text }) {
  return <div className="empty-state"><span className="empty-icon">{icon}</span><strong>{title}</strong>{text && <p>{text}</p>}</div>;
}

// Vidéo abstraite en boucle, partagée par l'écran de connexion et l'application
// (le composant reste monté d'un écran à l'autre : la vidéo ne redémarre pas).
const BG_BASE = import.meta.env.BASE_URL || "/";

function AmbientBackground() {
  const videoRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [calm, setCalm] = useState(() =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches || Boolean(navigator.connection?.saveData));

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setCalm(query.matches || Boolean(navigator.connection?.saveData));
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;
    const onVisibility = () => {
      if (document.hidden) video.pause();
      else video.play().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [calm]);

  return (
    <div className="ambient-bg" aria-hidden="true">
      {!calm && (
        <video ref={videoRef} className={`ambient-video ${ready ? "is-ready" : ""}`} autoPlay muted loop playsInline preload="auto"
          poster={`${BG_BASE}bg/poster.jpg`} onPlaying={() => setReady(true)} onError={() => setReady(false)}>
          <source src={`${BG_BASE}bg/abstract.webm`} type="video/webm" />
          <source src={`${BG_BASE}bg/abstract.mp4`} type="video/mp4" />
        </video>
      )}
    </div>
  );
}

function MessageSkeleton() {
  return <div className="skeleton-list" role="status" aria-label="Chargement des messages">{[0, 1, 2].map((i) => <div className={`skeleton-row ${i === 1 ? "skeleton-own" : ""}`} key={i}><span className="skeleton skeleton-avatar" /><div className="skeleton-col"><span className="skeleton skeleton-line" /><span className="skeleton skeleton-bubble" /></div></div>)}</div>;
}

function Toast({ toast }) {
  return <div className={`toast toast-${toast.type}${toast.closing ? " toast-leaving" : ""}`} role="status"><span className="toast-icon">{toast.type === "success" ? <Check size={17} /> : toast.type === "error" ? <X size={17} /> : <Bell size={17} />}</span><span>{toast.message}</span></div>;
}

function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="modal-card" role="dialog" aria-modal="true" aria-label={title}><div className="modal-header"><h2>{title}</h2><button className="icon-button" type="button" aria-label="Fermer" onClick={onClose}><X size={19} /></button></div>{children}</section></div>;
}

export default App;
