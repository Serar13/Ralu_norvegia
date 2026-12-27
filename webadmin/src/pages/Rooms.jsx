import { useEffect, useState } from 'react';
import { listRooms, saveRoom, deleteRoom, seedDefaultRooms } from '../lib/api.js';
import { useI18n } from '../context/I18nContext.jsx';
import { Plus, Trash, Edit, Save, Refresh } from '../components/Icons.jsx';

const EMPTY = { id: '', name: '', icon: '🧽', order: 99, tasks: [] };

export default function Rooms() {
  const { t } = useI18n();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rooms, setRooms] = useState([]);
  const [editing, setEditing] = useState(null); // room object or null

  async function load() {
    setLoading(true);
    setError('');
    try {
      setRooms(await listRooms());
    } catch (e) {
      setError(e.message ?? t('rooms.loadError'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleSeed() {
    setBusy(true);
    setError('');
    try {
      await seedDefaultRooms();
      await load();
    } catch (e) {
      setError(e.message ?? t('rooms.seedError'));
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(room) {
    setBusy(true);
    setError('');
    try {
      await saveRoom(room);
      setEditing(null);
      await load();
    } catch (e) {
      setError(e.message ?? t('rooms.saveError'));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id) {
    if (!window.confirm(t('rooms.deleteConfirm'))) return;
    setBusy(true);
    try {
      await deleteRoom(id);
      await load();
    } catch (e) {
      setError(e.message ?? t('rooms.deleteError'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="section-actions">
        <p className="muted">
          {t('rooms.intro')}
        </p>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn btn-ghost" onClick={load} disabled={loading || busy}>
            <Refresh width={18} height={18} /> {t('common.refresh')}
          </button>
          <button className="btn btn-primary" onClick={() => setEditing({ ...EMPTY })} disabled={busy}>
            <Plus width={18} height={18} /> {t('rooms.newRoom')}
          </button>
        </div>
      </div>

      {error && <div className="alert">{error}</div>}

      {loading ? (
        <div className="center-state">
          <div>
            <div className="spinner" />
            <p>{t('rooms.loading')}</p>
          </div>
        </div>
      ) : rooms.length === 0 ? (
        <div className="card center-state">
          <div>
            <div className="empty-emoji">🏠</div>
            <p>{t('rooms.emptyTitle')}</p>
            <p className="muted" style={{ maxWidth: 360, margin: '6px auto 16px' }}>
              {t('rooms.emptyBody')}
            </p>
            <button className="btn btn-primary" onClick={handleSeed} disabled={busy}>
              <Plus width={16} height={16} /> {busy ? t('rooms.seeding') : t('rooms.seedDefault')}
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))', gap: 18 }}>
          {rooms.map((room) => (
            <div className="card card-pad" key={room.id}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ fontSize: '1.7rem' }}>{room.icon}</span>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '1.05rem' }}>{room.name}</div>
                    <div className="muted" style={{ fontSize: '0.82rem' }}>
                      #{room.order} · {t('rooms.standardTasks', { count: room.tasks.length })}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="icon-btn" title={t('common.edit')} onClick={() => setEditing(room)}>
                    <Edit width={16} height={16} />
                  </button>
                  <button className="icon-btn danger" title={t('common.delete')} onClick={() => handleDelete(room.id)}>
                    <Trash width={16} height={16} />
                  </button>
                </div>
              </div>
              {room.tasks.length > 0 && (
                <ul style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {room.tasks.slice(0, 4).map((t, i) => (
                    <li key={i} className="muted" style={{ fontSize: '0.85rem', display: 'flex', gap: 8 }}>
                      <span style={{ color: 'var(--teal)' }}>•</span> {t}
                    </li>
                  ))}
                  {room.tasks.length > 4 && (
                    <li className="muted" style={{ fontSize: '0.82rem' }}>
                      {t('rooms.more', { count: room.tasks.length - 4 })}
                    </li>
                  )}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}

      {editing && (
        <RoomModal
          initial={editing}
          busy={busy}
          onClose={() => setEditing(null)}
          onSave={handleSave}
        />
      )}
    </>
  );
}

function RoomModal({ initial, busy, onClose, onSave }) {
  const { t } = useI18n();
  const [name, setName] = useState(initial.name);
  const [icon, setIcon] = useState(initial.icon);
  const [order, setOrder] = useState(initial.order);
  const [tasksText, setTasksText] = useState(initial.tasks.join('\n'));

  function submit() {
    onSave({
      id: initial.id,
      name: name.trim(),
      icon: icon.trim() || '🧽',
      order: Number(order) || 99,
      tasks: tasksText.split('\n').map((t) => t.trim()).filter(Boolean),
    });
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{initial.id ? t('rooms.modal.editTitle') : t('rooms.modal.newTitle')}</h3>
        <p className="muted" style={{ marginBottom: 18 }}>{t('rooms.modal.subtitle')}</p>

        <div style={{ display: 'flex', gap: 12 }}>
          <div className="field" style={{ flex: '0 0 80px' }}>
            <label>{t('rooms.modal.icon')}</label>
            <input className="input" value={icon} onChange={(e) => setIcon(e.target.value)} style={{ textAlign: 'center' }} />
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label>{t('rooms.modal.name')}</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('rooms.modal.namePlaceholder')} />
          </div>
          <div className="field" style={{ flex: '0 0 80px' }}>
            <label>{t('rooms.modal.order')}</label>
            <input className="input" type="number" value={order} onChange={(e) => setOrder(e.target.value)} />
          </div>
        </div>

        <div className="field">
          <label>{t('rooms.modal.tasks')}</label>
          <textarea
            className="input"
            rows={6}
            value={tasksText}
            onChange={(e) => setTasksText(e.target.value)}
            placeholder={t('rooms.modal.tasksPlaceholder')}
            style={{ resize: 'vertical', lineHeight: 1.6 }}
          />
        </div>

        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button className="btn btn-primary" onClick={submit} disabled={!name.trim() || busy}>
            <Save width={16} height={16} /> {busy ? t('templates.saving') : t('rooms.modal.save')}
          </button>
        </div>
      </div>
    </div>
  );
}
