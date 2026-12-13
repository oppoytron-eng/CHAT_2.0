import { useEffect, useState } from 'react'
import { Bell, Check, LogOut, MessageCircle, Settings, User, X } from 'lucide-react'

const tabs = [['messages', 'Messages', MessageCircle], ['notifications', 'Notifications', Bell], ['profile', 'Profil', User], ['settings', 'Réglages', Settings]]

const read = (key, fallback) => { try { return localStorage.getItem(key) ?? fallback } catch { return fallback } }
const save = (key, value) => { try { localStorage.setItem(key, value) } catch { /* stockage indisponible */ } }

export function HomeNav({ page, onChange, count }) {
  return <nav className="home-nav" aria-label="Navigation principale">
    {tabs.map(([id, label, Icon]) => <button key={id} type="button" className={page === id ? 'active' : ''} onClick={() => onChange(id)}>
      <Icon size={18} /> <span>{label}</span>{id === 'notifications' && count > 0 && <b>{count}</b>}
    </button>)}
  </nav>
}

export default function HomePages({ page, user, connected, groupCount, peopleCount, invitations, onInvitation, onLogout }) {
  const [bio, setBio] = useState(() => read(`bio:${user}`, ''))
  const [large, setLarge] = useState(() => read('large-text', '0') === '1')
  const [calm, setCalm] = useState(() => read('calm', '0') === '1')

  useEffect(() => {
    document.documentElement.classList.toggle('large-text', large)
    document.documentElement.classList.toggle('calm', calm)
    save('large-text', large ? '1' : '0')
    save('calm', calm ? '1' : '0')
  }, [large, calm])

  if (page === 'messages') return null

  return <main className="home-page">
    {page === 'notifications' && <>
      <h1>Notifications</h1>
      {invitations.length === 0 && <p className="muted">Rien de nouveau. Les invitations de groupe apparaîtront ici.</p>}
      {invitations.map((item) => <div className="home-row" key={item.group_name}>
        <div><strong>{item.group_name}</strong><span>Invité par {item.inviter}</span></div>
        <button type="button" className="primary-button" onClick={() => onInvitation(item.group_name, true)}><Check size={16} /> Accepter</button>
        <button type="button" className="secondary-button" onClick={() => onInvitation(item.group_name, false)}><X size={16} /> Refuser</button>
      </div>)}
    </>}
    {page === 'profile' && <>
      <div className="profile-hero"><span>{user.slice(0, 1).toUpperCase()}</span><h1>{user}</h1><p>{connected ? 'En ligne' : 'Hors ligne'}</p></div>
      <div className="profile-stats"><p><strong>{groupCount}</strong>Groupes</p><p><strong>{peopleCount}</strong>Personnes</p><p><strong>{invitations.length}</strong>Invitations</p></div>
      <label className="home-field">À propos de moi
        <textarea rows="3" value={bio} placeholder="Présente-toi en quelques mots" onChange={(e) => { setBio(e.target.value); save(`bio:${user}`, e.target.value) }} />
        <span className="muted">Enregistré sur cet appareil uniquement.</span>
      </label>
    </>}
    {page === 'settings' && <>
      <h1>Réglages</h1>
      <label className="home-row">Texte plus grand<input type="checkbox" checked={large} onChange={(e) => setLarge(e.target.checked)} /></label>
      <label className="home-row">Réduire les animations<input type="checkbox" checked={calm} onChange={(e) => setCalm(e.target.checked)} /></label>
      <button type="button" className="primary-button" onClick={onLogout}><LogOut size={16} /> Se déconnecter</button>
    </>}
  </main>
}
