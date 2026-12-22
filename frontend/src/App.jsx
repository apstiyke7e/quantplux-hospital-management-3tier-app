import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity, ArrowRight, ArrowUpRight, CalendarDays, Check, ChevronDown,
  ChevronRight, Clock3, Heart, LayoutDashboard, LogOut, Menu, MessageCircle,
  Search, Settings2, ShieldCheck, SlidersHorizontal, Stethoscope, UserRound,
  Users, X,
} from 'lucide-react';

const API = '/api';
const navItems = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'doctors', label: 'Find a doctor', icon: Stethoscope },
  { id: 'appointments', label: 'My appointments', icon: CalendarDays },
];
const departments = ['All specialties', 'Cardiology', 'Dermatology', 'Neurology', 'Pediatrics', 'Dentistry', 'Orthopedics'];
const avatarColors = ['#dce9e5', '#f1e5dc', '#e6e2f3', '#f1e8ce', '#dbe9f1', '#f4dfdf'];

function initials(name = '') {
  return name.split(' ').filter(Boolean).slice(-2).map((part) => part[0]).join('').toUpperCase();
}

function displayDate(date) {
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(date));
}

function displayTime(date) {
  return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(new Date(date));
}

async function request(path, options = {}) {
  const token = localStorage.getItem('quantplux-token');
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  const body = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.detail || 'Something went wrong. Please try again.');
  return body;
}

function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('quantplux-user')); } catch { return null; }
  });
  const [doctors, setDoctors] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [query, setQuery] = useState('');
  const [specialty, setSpecialty] = useState('All specialties');
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const notify = useCallback((message) => {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 3600);
  }, []);

  const loadDoctors = useCallback(async () => {
    const params = new URLSearchParams();
    if (query.trim()) params.set('search', query.trim());
    if (specialty !== 'All specialties') params.set('specialization', specialty);
    const data = await request(`/doctors?${params}`);
    setDoctors(data);
  }, [query, specialty]);

  const loadAppointments = useCallback(async () => {
    if (!user) {
      setAppointments([]);
      return;
    }
    setAppointments(await request('/appointments'));
  }, [user]);

  useEffect(() => {
    let alive = true;
    Promise.all([loadDoctors(), loadAppointments()])
      .catch((error) => { if (alive) notify(error.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [loadDoctors, loadAppointments]);

  const upcoming = useMemo(
    () => appointments.filter((item) => item.status === 'scheduled' && new Date(item.starts_at) >= new Date())
      .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at)),
    [appointments],
  );

  const handleAuth = async (event, mode, role) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    try {
      const result = await request(mode === 'login' ? '/auth/login' : '/auth/register', {
        method: 'POST',
        body: JSON.stringify(mode === 'login' ? payload : { ...payload, role }),
      });
      localStorage.setItem('quantplux-token', result.access_token);
      localStorage.setItem('quantplux-user', JSON.stringify(result.user));
      setUser(result.user);
      setModal(null);
      setActiveTab('overview');
      notify(`Welcome${result.user.full_name ? `, ${result.user.full_name.split(' ')[0]}` : ''}!`);
    } catch (error) { notify(error.message); }
  };

  const logout = () => {
    localStorage.removeItem('quantplux-token');
    localStorage.removeItem('quantplux-user');
    setUser(null);
    setAppointments([]);
    setActiveTab('overview');
    notify('You have been signed out.');
  };

  const openBooking = (doctor) => {
    if (!user) {
      setModal({ type: 'auth', mode: 'login', nextDoctor: doctor });
      return;
    }
    setModal({ type: 'booking', doctor });
  };

  const bookAppointment = async (event, doctor) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      await request('/appointments', {
        method: 'POST',
        body: JSON.stringify({
          doctor_id: doctor.id,
          starts_at: new Date(`${data.get('date')}T${data.get('time')}`).toISOString(),
          reason: data.get('reason'),
        }),
      });
      await loadAppointments();
      setModal(null);
      setActiveTab('appointments');
      notify('Your appointment is confirmed.');
    } catch (error) { notify(error.message); }
  };

  const changeAppointment = async (appointment, action) => {
    if (action === 'cancel') {
      if (!window.confirm('Cancel this appointment?')) return;
      try {
        await request(`/appointments/${appointment.id}`, { method: 'DELETE' });
        await loadAppointments();
        notify('Appointment cancelled.');
      } catch (error) { notify(error.message); }
    } else setModal({ type: 'reschedule', appointment });
  };

  const reschedule = async (event, appointment) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await request(`/appointments/${appointment.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ starts_at: new Date(`${form.get('date')}T${form.get('time')}`).toISOString() }),
      });
      await loadAppointments();
      setModal(null);
      notify('Appointment rescheduled.');
    } catch (error) { notify(error.message); }
  };

  const openAuth = (mode = 'login') => setModal({ type: 'auth', mode });
  const visibleDoctors = doctors.slice(0, activeTab === 'doctors' ? 100 : 3);
  const isAdmin = user?.role === 'admin';
  const isDoctor = user?.role === 'doctor';

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNavOpen ? 'sidebar-open' : ''}`}>
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setActiveTab('overview'); }}>
          <span className="brand-mark"><Activity size={21} strokeWidth={2.6} /></span>
          <span>quantplux<span className="brand-dot">.</span><small>HEALTHCARE</small></span>
        </a>
        <div className="workspace-label">WORKSPACE</div>
        <div className="nav-list">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button key={id} className={`nav-item ${activeTab === id ? 'active' : ''}`} onClick={() => { setActiveTab(id); setMobileNavOpen(false); }}>
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>
              {id === 'appointments' && upcoming.length > 0 && <span className="nav-count">{upcoming.length}</span>}
            </button>
          ))}
          {user && (isDoctor || isAdmin) && (
            <>
              <div className="workspace-label section-gap">MANAGEMENT</div>
              <button className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`} onClick={() => { setActiveTab('dashboard'); setMobileNavOpen(false); }}>
                <Users size={18} strokeWidth={1.8} /><span>{isAdmin ? 'Admin dashboard' : 'Doctor dashboard'}</span>
              </button>
            </>
          )}
        </div>
        <div className="sidebar-bottom">
          <div className="care-card">
            <span className="care-icon"><Heart size={16} fill="currentColor" /></span>
            <strong>Your health matters</strong>
            <p>Care that fits your life, from people who care.</p>
            <button onClick={() => setActiveTab('doctors')}>Explore care <ArrowRight size={14} /></button>
          </div>
          <button className="nav-item muted-nav" onClick={() => notify('Settings are coming soon.')}>
            <Settings2 size={18} /><span>Settings</span>
          </button>
          <div className="sidebar-footer"><span className="secure-dot" />Your information is secure</div>
        </div>
      </aside>
      {mobileNavOpen && <button className="mobile-overlay" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}

      <main className="main-area">
        <header className="topbar">
          <button className="mobile-menu icon-button" aria-label="Open navigation" onClick={() => setMobileNavOpen(true)}><Menu size={20} /></button>
          <div className="breadcrumb"><span>Workspace</span><ChevronRight size={14} /><strong>{activeTab === 'dashboard' ? (isAdmin ? 'Admin dashboard' : 'Doctor dashboard') : navItems.find((item) => item.id === activeTab)?.label || 'Overview'}</strong></div>
          <div className="topbar-actions">
            <button className="help-button" onClick={() => notify('Our care team is here to help: hello@quantplux.care')}><MessageCircle size={16} /> <span>Get help</span></button>
            {user ? (
              <div className="user-menu">
                <span className="top-avatar">{initials(user.full_name)}</span>
                <span className="user-meta"><strong>{user.full_name}</strong><small>{user.role}</small></span>
                <button className="icon-button logout-button" title="Sign out" onClick={logout}><LogOut size={17} /></button>
              </div>
            ) : (
              <div className="auth-actions"><button className="text-button" onClick={() => openAuth('login')}>Log in</button><button className="button button-small" onClick={() => openAuth('register')}>Get started</button></div>
            )}
          </div>
        </header>

        <div className="page-content">
          {(activeTab === 'overview' || activeTab === 'doctors') && (
            <>
              <section className="welcome-row">
                <div>
                  <div className="eyebrow"><span className="eyebrow-line" /> CARE, MADE SIMPLE</div>
                  <h1>{activeTab === 'doctors' ? <>Find your <em>doctor.</em></> : <>Good care starts<br className="mobile-break" /> with <em>you.</em></>}</h1>
                  <p className="welcome-copy">{activeTab === 'doctors' ? 'Meet trusted specialists who put your wellbeing first.' : 'Book trusted specialists, stay on top of your appointments, and take the next step in your health journey.'}</p>
                </div>
                <div className="welcome-graphic" aria-hidden="true">
                  <div className="graphic-orbit orbit-one" /><div className="graphic-orbit orbit-two" />
                  <div className="graphic-cross"><span /><span /></div>
                  <div className="graphic-caption"><span className="graphic-pulse" /> HERE FOR YOUR HEALTH</div>
                </div>
              </section>

              <section className="search-panel">
                <div className="search-field"><Search size={19} /><input aria-label="Search doctors" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search doctors, specialties..." /><kbd>⌘ K</kbd></div>
                <div className="search-divider" />
                <div className="specialty-wrap"><SlidersHorizontal size={17} /><select aria-label="Filter by specialty" value={specialty} onChange={(event) => setSpecialty(event.target.value)}>{departments.map((item) => <option key={item}>{item}</option>)}</select><ChevronDown size={15} className="select-chevron" /></div>
                <button className="button search-button" onClick={() => setActiveTab('doctors')}>Find a doctor <ArrowRight size={16} /></button>
              </section>

              {activeTab === 'overview' && (
                <div className="stats-grid">
                  <div className="stat-card"><div className="stat-top"><span>UPCOMING VISITS</span><span className="stat-icon teal-icon"><CalendarDays size={17} /></span></div><div className="stat-value">{upcoming.length.toString().padStart(2, '0')}</div><div className="stat-foot">{upcoming[0] ? <>Next visit <strong>{displayDate(upcoming[0].starts_at)}</strong></> : 'Your care journey starts here'}</div></div>
                  <div className="stat-card"><div className="stat-top"><span>AVAILABLE SPECIALISTS</span><span className="stat-icon lilac-icon"><Stethoscope size={17} /></span></div><div className="stat-value">{doctors.length.toString().padStart(2, '0')}<span className="stat-unit"> doctors</span></div><div className="stat-foot">Across {new Set(doctors.map((d) => d.specialization)).size} specialties</div></div>
                  <div className="stat-card stat-highlight"><div className="stat-top"><span>YOUR WELLBEING</span><span className="stat-icon white-icon"><Heart size={17} /></span></div><div className="stat-highlight-title">One step at a time.</div><div className="stat-foot">Small steps make a healthier you.</div><span className="highlight-arrow"><ArrowUpRight size={18} /></span></div>
                </div>
              )}

              <section className="section-block">
                <div className="section-heading">
                  <div><div className="eyebrow section-eyebrow">PERSONALIZED FOR YOU</div><h2>{activeTab === 'doctors' ? 'Our specialists' : 'Meet our specialists'}</h2><p>Thoughtful care from people who put you first.</p></div>
                  {activeTab !== 'doctors' && <button className="view-all" onClick={() => setActiveTab('doctors')}>View all doctors <ArrowRight size={15} /></button>}
                </div>
                <div className="doctor-grid">
                  {loading && <div className="empty-state">Finding your care team...</div>}
                  {!loading && visibleDoctors.length === 0 && <div className="empty-state">{doctors.length === 0 ? 'No doctors found. Try a different search.' : 'No more doctors to show.'}</div>}
                  {visibleDoctors.map((doctor, index) => <DoctorCard key={doctor.id} doctor={doctor} index={index} onBook={() => openBooking(doctor)} />)}
                </div>
              </section>

              {activeTab === 'overview' && (
                <section className="bottom-grid">
                  <div className="next-visit-card">
                    <div className="next-visit-top"><div><div className="eyebrow light-eyebrow">YOUR CARE PLAN</div><h3>{upcoming[0] ? 'Your next visit' : 'Ready when you are'}</h3></div><span className="next-visit-symbol"><CalendarDays size={20} /></span></div>
                    {upcoming[0] ? <><div className="visit-doctor"><span className="visit-avatar">{initials(upcoming[0].doctor?.name)}</span><div><strong>{upcoming[0].doctor?.name}</strong><span>{upcoming[0].doctor?.specialization}</span></div><span className="visit-status">CONFIRMED</span></div><div className="visit-details"><span><CalendarDays size={15} />{displayDate(upcoming[0].starts_at)}</span><span><Clock3 size={15} />{displayTime(upcoming[0].starts_at)}</span></div><button className="next-visit-link" onClick={() => setActiveTab('appointments')}>Manage appointment <ArrowRight size={15} /></button></> : <><p className="next-visit-copy">Explore our specialists and find the right care for you.</p><button className="next-visit-link" onClick={() => setActiveTab('doctors')}>Browse doctors <ArrowRight size={15} /></button></>}
                  </div>
                  <div className="wellness-card"><div className="wellness-icon"><ShieldCheck size={20} /></div><div className="eyebrow section-eyebrow">CARE YOU CAN TRUST</div><h3>Here for every<br />part of your health.</h3><p>From your first question to your next check-in, we're with you every step.</p><div className="wellness-points"><span><Check size={14} /> Vetted specialists</span><span><Check size={14} /> Care on your schedule</span></div></div>
                </section>
              )}
            </>
          )}

          {activeTab === 'appointments' && (
            <AppointmentsView appointments={appointments} user={user} onBook={() => setActiveTab('doctors')} onAction={changeAppointment} />
          )}

          {activeTab === 'dashboard' && user && <ManagementDashboard user={user} appointments={appointments} notify={notify} />}
        </div>
        <footer className="page-footer"><span>© 2025 Quantplux Health</span><span>Thoughtful care, right where you need it.</span><span className="footer-secure"><ShieldCheck size={14} /> HIPAA-minded by design</span></footer>
      </main>

      {modal?.type === 'auth' && <AuthModal mode={modal.mode} onClose={() => setModal(null)} onSubmit={handleAuth} />}
      {modal?.type === 'booking' && <BookingModal doctor={modal.doctor} onClose={() => setModal(null)} onSubmit={bookAppointment} />}
      {modal?.type === 'reschedule' && <RescheduleModal appointment={modal.appointment} onClose={() => setModal(null)} onSubmit={reschedule} />}
      {notice && <div className="toast"><span className="toast-mark"><Check size={14} /></span>{notice}<button onClick={() => setNotice('')} aria-label="Dismiss"><X size={15} /></button></div>}
    </div>
  );
}

function DoctorCard({ doctor, index, onBook }) {
  const color = avatarColors[index % avatarColors.length];
  return (
    <article className="doctor-card">
      <div className="doctor-card-top"><span className="doctor-availability"><span /> Accepting patients</span><button className="favorite-button" aria-label="Save doctor" onClick={(event) => { event.currentTarget.classList.toggle('favorited'); }}><Heart size={17} /></button></div>
      <div className="doctor-profile">
        <div className="doctor-avatar" style={{ background: color }}><UserRound size={26} strokeWidth={1.6} /></div>
        <div><h3>{doctor.name}</h3><span className="doctor-specialty">{doctor.specialization}</span></div>
      </div>
      <p className="doctor-bio">{doctor.bio || `Providing thoughtful ${doctor.specialization.toLowerCase()} care with a patient-first approach.`}</p>
      <div className="doctor-meta"><span><span className="rating-star">★</span>{doctor.rating ?? '4.9'} <span className="rating-count">(120+)</span></span><span>{doctor.experience_years ?? 8}+ yrs experience</span></div>
      <div className="doctor-card-bottom"><span className="doctor-location">{doctor.location || 'Quantplux Medical Center'}</span><button className="card-book-button" onClick={onBook}>Book visit <ArrowRight size={14} /></button></div>
    </article>
  );
}

function AppointmentsView({ appointments, user, onBook, onAction }) {
  const [filter, setFilter] = useState('All visits');
  const filtered = appointments.filter((item) => filter === 'All visits' || (filter === 'Upcoming' ? item.status === 'scheduled' && new Date(item.starts_at) >= new Date() : item.status !== 'scheduled' || new Date(item.starts_at) < new Date()));
  return (
    <section className="appointments-page">
      <div className="appointments-title-row"><div><div className="eyebrow"><span className="eyebrow-line" /> YOUR CARE, ORGANIZED</div><h1>My <em>appointments.</em></h1><p className="welcome-copy">Keep track of your upcoming visits and care history.</p></div><button className="button" onClick={onBook}>Book an appointment <ArrowRight size={16} /></button></div>
      <div className="appointment-toolbar"><div className="appointment-tabs">{['All visits', 'Upcoming', 'Past visits'].map((item) => <button key={item} className={filter === item ? 'selected' : ''} onClick={() => setFilter(item)}>{item}</button>)}</div><span>{filtered.length} {filtered.length === 1 ? 'visit' : 'visits'}</span></div>
      {filtered.length === 0 ? <div className="appointments-empty"><div className="empty-calendar"><CalendarDays size={25} /></div><h3>{user ? 'Your care journey starts here.' : 'Sign in to see your visits.'}</h3><p>{user ? 'Find a specialist and book the care you deserve.' : 'Log in or create an account to manage appointments.'}</p><button className="button" onClick={onBook}>Find a doctor <ArrowRight size={15} /></button></div> :
        <div className="appointment-list">{filtered.map((appointment) => {
          const upcoming = appointment.status === 'scheduled' && new Date(appointment.starts_at) >= new Date();
          return <article className="appointment-row" key={appointment.id}>
            <div className="appointment-date"><strong>{new Date(appointment.starts_at).getDate().toString().padStart(2, '0')}</strong><span>{new Intl.DateTimeFormat('en-US', { month: 'short' }).format(new Date(appointment.starts_at)).toUpperCase()}</span></div>
            <div className="appointment-doctor"><span className="visit-avatar">{initials(appointment.doctor?.name)}</span><div><strong>{appointment.doctor?.name || 'Care specialist'}</strong><span>{appointment.doctor?.specialization || 'Medical visit'}</span></div></div>
            <div className="appointment-time"><span><Clock3 size={15} />{displayTime(appointment.starts_at)}</span><span>{displayDate(appointment.starts_at)}</span></div>
            <span className={`appointment-status ${upcoming ? 'status-confirmed' : `status-${appointment.status}`}`}><span />{upcoming ? 'Confirmed' : appointment.status}</span>
            {upcoming && <div className="appointment-actions"><button onClick={() => onAction(appointment, 'reschedule')}>Reschedule</button><button className="cancel-action" onClick={() => onAction(appointment, 'cancel')}>Cancel</button></div>}
          </article>;
        })}</div>}
    </section>
  );
}

function ManagementDashboard({ user, appointments, notify }) {
  const [team, setTeam] = useState([]);
  const [counts, setCounts] = useState(null);
  const [showNurseForm, setShowNurseForm] = useState(false);
  useEffect(() => {
    if (user.role === 'admin') {
      request('/admin/overview')
        .then((result) => { setTeam(result.users || []); setCounts(result.counts); })
        .catch((error) => notify(error.message));
    }
  }, [user, notify]);
  const managedAppointments = user.role === 'admin' ? appointments : appointments;
  const createNurse = async (event) => {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      const nurse = await request('/admin/nurses', { method: 'POST', body: JSON.stringify(payload) });
      setTeam((current) => [nurse, ...current]);
      setCounts((current) => ({ ...current, nurses: (current?.nurses || 0) + 1 }));
      setShowNurseForm(false);
      notify('Nurse account created.');
    } catch (error) { notify(error.message); }
  };
  return (
    <section className="management-page">
      <div className="eyebrow"><span className="eyebrow-line" /> {user.role === 'admin' ? 'CARE NETWORK' : 'YOUR PRACTICE'}</div>
      <h1>{user.role === 'admin' ? <>Admin <em>dashboard.</em></> : <>Good to see you, <em>{user.full_name.split(' ')[0]}.</em></>}</h1>
      <p className="welcome-copy">{user.role === 'admin' ? 'A clear view of your people and appointments.' : 'A snapshot of the appointments in your care.'}</p>
      <div className="management-stats">
        {(user.role === 'admin' ? [['PATIENTS', counts?.patients || 0], ['DOCTORS', counts?.doctors || 0], ['NURSES', counts?.nurses || 0], ['APPOINTMENTS', counts?.appointments || 0]] : [['TOTAL APPOINTMENTS', managedAppointments.length], ['UPCOMING VISITS', managedAppointments.filter((item) => item.status === 'scheduled').length], ['PATIENTS SEEN', new Set(managedAppointments.map((item) => item.patient_id)).size]]).map(([label, value]) => <div className="management-stat" key={label}><span>{label}</span><strong>{String(value).padStart(2, '0')}</strong></div>)}
      </div>
      {user.role === 'admin' && <div className="management-section"><div className="section-heading"><div><div className="eyebrow section-eyebrow">TEAM DIRECTORY</div><h2>People in your care network</h2></div><button className="button button-small" onClick={() => setShowNurseForm((shown) => !shown)}>{showNurseForm ? 'Close' : 'Add a nurse'}</button></div>{showNurseForm && <form className="nurse-form" onSubmit={createNurse}><label>Full name<input name="full_name" minLength="2" maxLength="120" placeholder="e.g. Jordan Lee" required /></label><label>Email address<input name="email" type="email" placeholder="nurse@example.com" required /></label><label>Temporary password<input name="password" type="password" minLength="8" placeholder="At least 8 characters" required /></label><button className="button button-small" type="submit">Create nurse account</button></form>}<div className="team-table">{team.length ? team.map((person) => <div className="team-row" key={person.id}><span className="top-avatar">{initials(person.full_name)}</span><strong>{person.full_name}</strong><span>{person.email}</span><span className="role-pill">{person.role}</span></div>) : <div className="empty-state">No team members yet.</div>}</div></div>}
      {user.role === 'doctor' && <div className="management-section"><div className="section-heading"><div><div className="eyebrow section-eyebrow">PATIENT CARE</div><h2>Your appointment schedule</h2></div></div><div className="appointment-list">{managedAppointments.length ? managedAppointments.map((appointment) => <div className="appointment-row" key={appointment.id}><div className="appointment-date"><strong>{new Date(appointment.starts_at).getDate().toString().padStart(2, '0')}</strong><span>{new Intl.DateTimeFormat('en-US', { month: 'short' }).format(new Date(appointment.starts_at)).toUpperCase()}</span></div><div className="appointment-doctor"><span className="visit-avatar">{initials(appointment.patient?.full_name)}</span><div><strong>{appointment.patient?.full_name || 'Patient'}</strong><span>{appointment.reason || 'General consultation'}</span></div></div><div className="appointment-time"><span><Clock3 size={15} />{displayTime(appointment.starts_at)}</span><span>{displayDate(appointment.starts_at)}</span></div><span className="appointment-status status-confirmed"><span />{appointment.status}</span></div>) : <div className="empty-state">Your patient appointments will appear here.</div>}</div></div>}
    </section>
  );
}

function AuthModal({ mode, onClose, onSubmit }) {
  const [tab, setTab] = useState(mode);
  const [role, setRole] = useState('patient');
  const [doctorFields, setDoctorFields] = useState(false);
  return <Modal onClose={onClose} wide>
    <div className="auth-modal">
      <div className="modal-kicker"><span className="brand-mark"><Activity size={18} /></span> QUANTPLUX CARE</div>
      <h2>{tab === 'login' ? 'Welcome back.' : 'Your care starts here.'}</h2>
      <p>{tab === 'login' ? 'Sign in to pick up where you left off.' : 'Create an account to connect with trusted care.'}</p>
      <div className="auth-switch"><button className={tab === 'login' ? 'active' : ''} onClick={() => setTab('login')}>Log in</button><button className={tab === 'register' ? 'active' : ''} onClick={() => setTab('register')}>Create account</button></div>
      <form className="modal-form" onSubmit={(event) => onSubmit(event, tab, role)}>
        {tab === 'register' && <>
          <label>Full name<input name="full_name" placeholder="e.g. Alex Morgan" autoComplete="name" required /></label>
          <label>I am a<select value={role} onChange={(event) => { setRole(event.target.value); setDoctorFields(event.target.value === 'doctor'); }}><option value="patient">Patient</option><option value="doctor">Doctor</option></select></label>
          {doctorFields && <><label>Specialty<input name="specialization" placeholder="e.g. Cardiology" required /></label><label>Years of experience<input name="experience_years" type="number" min="0" max="70" defaultValue="5" required /></label></>}
        </>}
        <label>Email address<input name="email" type="email" placeholder="you@example.com" autoComplete="email" required /></label>
        <label>Password<input name="password" type="password" placeholder="At least 8 characters" minLength="8" autoComplete={tab === 'login' ? 'current-password' : 'new-password'} required /></label>
        <button className="button modal-submit" type="submit">{tab === 'login' ? 'Sign in to your account' : role === 'doctor' ? 'Create doctor profile' : 'Create patient account'} <ArrowRight size={16} /></button>
      </form>
      <p className="auth-privacy"><ShieldCheck size={14} /> Your information is encrypted and protected.</p>
    </div>
  </Modal>;
}

function BookingModal({ doctor, onClose, onSubmit }) {
  const [date, setDate] = useState(() => { const value = new Date(); value.setDate(value.getDate() + 1); return value.toISOString().split('T')[0]; });
  return <Modal onClose={onClose}>
    <div className="booking-modal"><div className="eyebrow"><span className="eyebrow-line" /> BOOK YOUR VISIT</div><h2>Make time for <em>you.</em></h2><p className="modal-description">Choose a time with {doctor.name}.</p>
      <form className="modal-form" onSubmit={(event) => onSubmit(event, doctor)}>
        <label>Appointment date<input name="date" type="date" min={new Date().toISOString().split('T')[0]} value={date} onChange={(event) => setDate(event.target.value)} required /></label>
        <label>Available time<select name="time" required><option value="">Choose a time</option>{['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '13:00', '13:30', '14:00', '14:30', '15:00', '15:30'].map((time) => <option key={time} value={time}>{new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(new Date(`2000-01-01T${time}`))}</option>)}</select></label>
        <label>What brings you in? <span className="optional-label">Optional</span><textarea name="reason" placeholder="A short note for your doctor..." rows="3" maxLength="500" /></label>
        <button className="button modal-submit" type="submit">Confirm appointment <ArrowRight size={16} /></button>
      </form>
    </div>
  </Modal>;
}

function RescheduleModal({ appointment, onClose, onSubmit }) {
  return <Modal onClose={onClose}><div className="booking-modal"><div className="eyebrow"><span className="eyebrow-line" /> UPDATE YOUR VISIT</div><h2>Let's find a better <em>time.</em></h2><p className="modal-description">Choose a new time with {appointment.doctor?.name}.</p><form className="modal-form" onSubmit={(event) => onSubmit(event, appointment)}><label>New date<input name="date" type="date" min={new Date().toISOString().split('T')[0]} defaultValue={new Date(appointment.starts_at).toISOString().split('T')[0]} required /></label><label>New time<select name="time" defaultValue={new Date(appointment.starts_at).toTimeString().slice(0, 5)} required>{['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '13:00', '13:30', '14:00', '14:30', '15:00', '15:30'].map((time) => <option key={time} value={time}>{new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(new Date(`2000-01-01T${time}`))}</option>)}</select></label><button className="button modal-submit">Save new time <ArrowRight size={16} /></button></form></div></Modal>;
}

function Modal({ children, onClose, wide = false }) {
  useEffect(() => {
    const handleKey = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKey);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', handleKey); document.body.style.overflow = ''; };
  }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><div className={`modal-card ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true"><button className="modal-close" aria-label="Close dialog" onClick={onClose}><X size={19} /></button>{children}</div></div>;
}

export default App;
