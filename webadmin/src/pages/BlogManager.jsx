import { useEffect, useState } from 'react';
import { listBlogPosts, saveBlogPost, deleteBlogPost } from '../lib/api.js';
import { Edit, Plus, Refresh, Save, Trash, X } from '../components/Icons.jsx';

const BLOG_CATEGORIES = ['Vaskerutiner', 'Organisering', 'Renholdstips', 'Gode vaner'];

const EMPTY_POST = {
  id: '',
  title: '',
  slug: '',
  excerpt: '',
  content: '',
  image: '',
  category: 'Renholdstips',
  published: true,
  featured: false,
  seoTitle: '',
  seoDescription: '',
};

export default function BlogManager() {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [posts, setPosts] = useState([]);
  const [editing, setEditing] = useState(null);

  async function load() {
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      const data = await listBlogPosts();
      setPosts(data);
    } catch (e) {
      setError(e.message ?? 'Kunne ikke laste inn blogginnlegg.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function handleAdd() {
    setError('');
    setSuccess('');
    setEditing({ ...EMPTY_POST });
  }

  function handleEdit(post) {
    setError('');
    setSuccess('');
    setEditing({ ...post });
  }

  async function handleDelete(id) {
    if (!window.confirm('Er du sikker på at du vil slette dette innlegget?')) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await deleteBlogPost(id);
      setSuccess('Innlegget ble slettet.');
      await load();
    } catch (e) {
      setError(e.message ?? 'Kunne ikke slette innlegget.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(event) {
    event.preventDefault();
    if (!editing) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await saveBlogPost(editing);
      setSuccess('Blogginnlegget ble lagret.');
      setEditing(null);
      await load();
    } catch (e) {
      setError(e.message ?? 'Kunne ikke lagre blogginnlegget.');
    } finally {
      setBusy(false);
    }
  }

  function handleTitleChange(val) {
    if (!editing) return;
    const slug = val
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[æ]/g, 'ae')
      .replace(/[ø]/g, 'o')
      .replace(/[å]/g, 'a')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    setEditing((current) => ({
      ...current,
      title: val,
      slug: current.id ? current.slug : slug, // Only auto-slug if it is a new post
    }));
  }

  if (loading) {
    return (
      <div className="card loading-stage">
        <p>Laster innlegg...</p>
      </div>
    );
  }

  return (
    <div className="blog-manager">
      <div className="page-actions" style={{ marginBottom: 20 }}>
        <h2>Vaskebloggen</h2>
        <div className="btn-group">
          <button type="button" className="btn btn-ghost" onClick={load} disabled={busy}>
            <Refresh width={16} height={16} /> Oppdater
          </button>
          <button type="button" className="btn btn-primary" onClick={handleAdd} disabled={busy}>
            <Plus width={16} height={16} /> Nytt innlegg
          </button>
        </div>
      </div>

      {error && <div className="alert error">{error}</div>}
      {success && <div className="alert success">{success}</div>}

      {editing ? (
        <form onSubmit={handleSave} className="edit-form card">
          <div className="form-head" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 20 }}>
            <h3>{editing.id ? 'Rediger innlegg' : 'Opprett nytt innlegg'}</h3>
            <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>
              <X width={16} height={16} /> Avbryt
            </button>
          </div>

          <div className="field">
            <label>Tittel</label>
            <input
              value={editing.title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder="Skriv tittel her..."
              required
            />
          </div>

          <div className="grid-2">
            <div className="field">
              <label>Slug (URL path)</label>
              <input
                value={editing.slug}
                onChange={(e) => setEditing((c) => ({ ...c, slug: e.target.value }))}
                placeholder="tittel-pa-innlegg"
                required
              />
            </div>
            <div className="field">
              <label>Kategori</label>
              <select
                value={editing.category}
                onChange={(e) => setEditing((c) => ({ ...c, category: e.target.value }))}
              >
                {BLOG_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label>Cover Bilde URL</label>
            <input
              value={editing.image}
              onChange={(e) => setEditing((c) => ({ ...c, image: e.target.value }))}
              placeholder="https://..."
            />
          </div>

          <div className="field">
            <label>Utdrag (Kort oppsummering til forsiden)</label>
            <input
              value={editing.excerpt}
              onChange={(e) => setEditing((c) => ({ ...c, excerpt: e.target.value }))}
              placeholder="Kort intro på 1-2 setninger..."
              required
            />
          </div>

          <div className="field">
            <label>Innhold (HTML eller ren tekst)</label>
            <textarea
              value={editing.content}
              onChange={(e) => setEditing((c) => ({ ...c, content: e.target.value }))}
              rows={12}
              placeholder="Skriv hele artikkelen her..."
              required
            />
          </div>

          <div className="checkboxes" style={{ display: 'flex', gap: 20, margin: '20px 0' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="checkbox"
                checked={editing.published}
                onChange={(e) => setEditing((c) => ({ ...c, published: e.target.checked }))}
              />
              Publisert (Synlig på nettsiden)
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="checkbox"
                checked={editing.featured}
                onChange={(e) => setEditing((c) => ({ ...c, featured: e.target.checked }))}
              />
              Fremhevet artikkel
            </label>
          </div>

          <div className="seo-collapsible card" style={{ background: '#fcfbf9', border: '1px dashed #d5cbd0' }}>
            <h4>Søkemotoroptimalisering (SEO)</h4>
            <div className="field">
              <label>SEO Tittel (Tittel i nettleser)</label>
              <input
                value={editing.seoTitle}
                onChange={(e) => setEditing((c) => ({ ...c, seoTitle: e.target.value }))}
                placeholder="Tittel til Google-søk..."
              />
            </div>
            <div className="field">
              <label>SEO Meta-beskrivelse</label>
              <textarea
                value={editing.seoDescription}
                onChange={(e) => setEditing((c) => ({ ...c, seoDescription: e.target.value }))}
                rows={2}
                placeholder="Beskrivelse til Google-søk..."
              />
            </div>
          </div>

          <div className="form-actions" style={{ marginTop: 20 }}>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <Save width={18} height={18} /> {busy ? 'Lagrer...' : 'Lagre blogginnlegg'}
            </button>
          </div>
        </form>
      ) : (
        <div className="posts-table-wrapper card">
          {posts.length === 0 ? (
            <div className="empty-stage" style={{ padding: '40px 0', textAlign: 'center' }}>
              <p>Ingen blogginnlegg er opprettet ennå.</p>
              <button type="button" className="btn btn-primary" onClick={handleAdd} style={{ marginTop: 12 }}>
                Opprett det første innlegget
              </button>
            </div>
          ) : (
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Tittel</th>
                  <th>Kategori</th>
                  <th>Status</th>
                  <th>Fremhevet</th>
                  <th>Dato</th>
                  <th>Handlinger</th>
                </tr>
              </thead>
              <tbody>
                {posts.map((post) => (
                  <tr key={post.id}>
                    <td>
                      <strong>{post.title}</strong>
                      <div className="sub-text" style={{ fontSize: '0.8rem', color: '#666' }}>/{post.slug}</div>
                    </td>
                    <td>{post.category}</td>
                    <td>
                      <span className={`status-badge ${post.published ? 'status-active' : 'status-inactive'}`} style={{
                        background: post.published ? '#e2f4ea' : '#fcedea',
                        color: post.published ? '#137333' : '#c5221f',
                        padding: '3px 8px',
                        borderRadius: 12,
                        fontSize: '0.8rem'
                      }}>
                        {post.published ? 'Publisert' : 'Kladd'}
                      </span>
                    </td>
                    <td>{post.featured ? 'Ja' : 'Nei'}</td>
                    <td>{post.createdAtMillis ? new Date(post.createdAtMillis).toLocaleDateString('nb-NO') : 'Nylig'}</td>
                    <td>
                      <div className="btn-group">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleEdit(post)} disabled={busy}>
                          <Edit width={14} height={14} /> Rediger
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm btn-danger" onClick={() => handleDelete(post.id)} disabled={busy} style={{ color: '#c5221f' }}>
                          <Trash width={14} height={14} /> Slett
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
