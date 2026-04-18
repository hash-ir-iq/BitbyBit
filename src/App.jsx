import React, { useState, useEffect, useMemo } from 'react';
import { 
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer 
} from 'recharts';

// --- CONFIGURATION ---
const API_PY = 'http://localhost:8000';
const API_NODE = 'http://localhost:3001';

const USERS = [
  { id: 1, name: 'Ali Raza', role: 'worker' },
  { id: 3, name: 'Sara Khan', role: 'verifier' },
  { id: 4, name: 'Tariq Ahmed', role: 'advocate' }
];

// --- SHARED UI COMPONENTS ---
const Spinner = () => (
  <div className="flex justify-center items-center p-4">
    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
  </div>
);

const ErrorAlert = ({ message }) => (
  message ? <div className="bg-red-100 border-l-4 border-red-500 text-red-700 p-4 mb-4" role="alert">{message}</div> : null
);

const Badge = ({ text, type }) => {
  const colors = {
    verified: 'bg-green-100 text-green-800',
    unverified: 'bg-gray-100 text-gray-800',
    pending: 'bg-yellow-100 text-yellow-800',
    flagged: 'bg-red-100 text-red-800',
    open: 'bg-blue-100 text-blue-800',
    escalated: 'bg-purple-100 text-purple-800',
    resolved: 'bg-teal-100 text-teal-800',
  };
  return (
    <span className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full ${colors[text.toLowerCase()] || 'bg-gray-100'}`}>
      {text}
    </span>
  );
};

// --- WORKER TABS ---
const EarningsTab = ({ workerId }) => {
  const [shifts, setShifts] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [anomalies, setAnomalies] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const [shiftsRes, analyticsRes] = await Promise.all([
          fetch(`${API_PY}/shifts/${workerId}`),
          fetch(`${API_PY}/analytics/worker/${workerId}`)
        ]);
        if (!shiftsRes.ok || !analyticsRes.ok) throw new Error("Failed to fetch data");
        setShifts(await shiftsRes.json());
        setAnalytics(await analyticsRes.json());
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [workerId]);

  const checkAnomalies = async () => {
    try {
      const res = await fetch(`${API_PY}/anomaly/detect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ worker_id: workerId, shifts })
      });
      if (!res.ok) throw new Error("Anomaly detection failed");
      const data = await res.json();
      setAnomalies(data.anomalies);
    } catch (err) {
      setError(err.message);
    }
  };

  const avgNet = shifts.length ? (shifts.reduce((acc, s) => acc + s.net_received, 0) / shifts.length) : 0;

  if (loading) return <Spinner />;

  return (
    <div className="space-y-6">
      <ErrorAlert message={error} />
      
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-bold">Shift History</h2>
        <button onClick={checkAnomalies} className="bg-blue-600 text-white px-4 py-2 rounded shadow hover:bg-blue-700">
          Check for Anomalies
        </button>
      </div>

      {anomalies !== null && (
        <div className={`p-4 rounded border ${anomalies.length > 0 ? 'bg-yellow-50 border-yellow-400 text-yellow-800' : 'bg-green-50 border-green-400 text-green-800'}`}>
          <h3 className="font-bold mb-2">{anomalies.length > 0 ? 'Anomalies Detected:' : 'All clear! No anomalies found.'}</h3>
          <ul className="list-disc pl-5">
            {anomalies.map((a, i) => <li key={i}>{a.explanation}</li>)}
          </ul>
        </div>
      )}

      <div className="overflow-x-auto bg-white rounded shadow">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              {['Date', 'Platform', 'Hours', 'Gross', 'Deduction', 'Net', 'Status'].map(h => (
                <th key={h} className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {shifts.map(s => (
              <tr key={s.id}>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{s.shift_date}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{s.platform}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{s.hours_worked}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{s.gross_earned}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{s.platform_deduction}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-gray-900">{s.net_received}</td>
                <td className="px-6 py-4 whitespace-nowrap"><Badge text={s.verification_status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {analytics && (
        <div className="bg-white p-6 rounded shadow grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2">
            <h3 className="text-lg font-bold mb-4">Weekly Net Earnings</h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={[...analytics.weekly_totals].reverse()}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="week_start" />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="total_net" stroke="#2563eb" name="Total Net" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="bg-gray-50 p-4 rounded border flex flex-col justify-center items-center text-center">
            <h3 className="text-sm font-bold text-gray-500 uppercase tracking-wide mb-2">City-Wide Median Comparison</h3>
            <div className="text-3xl font-bold text-gray-800 mb-1">
              Rs {analytics.city_median_net.toFixed(0)}
            </div>
            <div className="text-sm text-gray-500">City Median per Shift</div>
            <div className="mt-4 text-2xl font-bold text-blue-600">
              Rs {avgNet.toFixed(0)}
            </div>
            <div className="text-sm text-gray-500">Your Average per Shift</div>
          </div>
        </div>
      )}
    </div>
  );
};

const LogShiftTab = ({ workerId }) => {
  const [form, setForm] = useState({ platform: 'Bykea', shift_date: '', hours_worked: '', gross_earned: '', platform_deduction: '' });
  const [status, setStatus] = useState({ loading: false, error: '', success: false });

  const netReceived = (parseFloat(form.gross_earned) || 0) - (parseFloat(form.platform_deduction) || 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus({ loading: true, error: '', success: false });
    try {
      const payload = { ...form, worker_id: workerId, net_received: netReceived };
      const res = await fetch(`${API_PY}/shifts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error("Failed to log shift");
      setStatus({ loading: false, error: '', success: true });
      setForm({ platform: 'Bykea', shift_date: '', hours_worked: '', gross_earned: '', platform_deduction: '' });
    } catch (err) {
      setStatus({ loading: false, error: err.message, success: false });
    }
  };

  return (
    <div className="max-w-xl mx-auto bg-white p-6 rounded shadow">
      <h2 className="text-2xl font-bold mb-6">Log a New Shift</h2>
      <ErrorAlert message={status.error} />
      {status.success && <div className="bg-green-100 text-green-800 p-3 rounded mb-4">Shift logged successfully!</div>}
      
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700">Platform</label>
          <select className="mt-1 block w-full border border-gray-300 rounded p-2" value={form.platform} onChange={e => setForm({...form, platform: e.target.value})}>
            <option>Bykea</option><option>Careem</option><option>Foodpanda</option><option>InDrive</option><option>Other</option>
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700">Date</label>
          <input type="date" required className="mt-1 block w-full border border-gray-300 rounded p-2" value={form.shift_date} onChange={e => setForm({...form, shift_date: e.target.value})} />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700">Hours Worked</label>
          <input type="number" step="0.1" required className="mt-1 block w-full border border-gray-300 rounded p-2" value={form.hours_worked} onChange={e => setForm({...form, hours_worked: e.target.value})} />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700">Gross Earned</label>
            <input type="number" required className="mt-1 block w-full border border-gray-300 rounded p-2" value={form.gross_earned} onChange={e => setForm({...form, gross_earned: e.target.value})} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700">Platform Deduction</label>
            <input type="number" required className="mt-1 block w-full border border-gray-300 rounded p-2" value={form.platform_deduction} onChange={e => setForm({...form, platform_deduction: e.target.value})} />
          </div>
        </div>
        <div className="p-4 bg-gray-50 border rounded text-right">
          <span className="text-sm text-gray-500 mr-4">Net Received:</span>
          <span className="text-2xl font-bold text-gray-900">{netReceived.toFixed(2)}</span>
        </div>
        <button type="submit" disabled={status.loading} className="w-full bg-blue-600 text-white p-3 rounded font-bold hover:bg-blue-700">
          {status.loading ? 'Saving...' : 'Submit Shift'}
        </button>
      </form>
    </div>
  );
};

const GrievancesTab = ({ workerId }) => {
  const [grievances, setGrievances] = useState([]);
  const [form, setForm] = useState({ platform: 'Bykea', category: 'payment_delay', description: '' });
  const [status, setStatus] = useState({ loading: true, error: '' });

  const fetchGrievances = async () => {
    try {
      const res = await fetch(`${API_NODE}/grievances?worker_id=${workerId}`);
      if (!res.ok) throw new Error("Failed to fetch grievances");
      setGrievances(await res.json());
    } catch (err) {
      setStatus({ ...status, error: err.message });
    } finally {
      setStatus(prev => ({ ...prev, loading: false }));
    }
  };

  useEffect(() => { fetchGrievances(); }, [workerId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_NODE}/grievances`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, worker_id: workerId })
      });
      if (!res.ok) throw new Error("Failed to submit grievance");
      setForm({ ...form, description: '' });
      fetchGrievances();
    } catch (err) {
      setStatus({ ...status, error: err.message });
    }
  };

  if (status.loading) return <Spinner />;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-1 bg-white p-6 rounded shadow h-fit">
        <h3 className="text-lg font-bold mb-4">File a Grievance</h3>
        <ErrorAlert message={status.error} />
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium">Platform</label>
            <input type="text" required className="w-full border rounded p-2" value={form.platform} onChange={e => setForm({...form, platform: e.target.value})} />
          </div>
          <div>
            <label className="block text-sm font-medium">Category</label>
            <select className="w-full border rounded p-2" value={form.category} onChange={e => setForm({...form, category: e.target.value})}>
              <option value="payment_delay">Payment Delay</option>
              <option value="commission_change">Commission Change</option>
              <option value="deactivation">Deactivation</option>
              <option value="account_issue">Account Issue</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium">Description</label>
            <textarea required rows="4" className="w-full border rounded p-2" value={form.description} onChange={e => setForm({...form, description: e.target.value})}></textarea>
          </div>
          <button type="submit" className="w-full bg-red-600 text-white p-2 rounded hover:bg-red-700">Submit</button>
        </form>
      </div>

      <div className="lg:col-span-2 bg-white rounded shadow overflow-hidden">
        <h3 className="text-lg font-bold p-6 border-b">My Grievances</h3>
        <ul className="divide-y divide-gray-200">
          {grievances.map(g => (
            <li key={g.id} className="p-6">
              <div className="flex justify-between items-start mb-2">
                <div>
                  <span className="font-bold text-gray-900 mr-2">{g.platform}</span>
                  <span className="text-sm text-gray-500 uppercase tracking-wide">{g.category.replace('_', ' ')}</span>
                </div>
                <Badge text={g.status} />
              </div>
              <p className="text-gray-700 mt-2">{g.description}</p>
              <div className="text-xs text-gray-400 mt-2">{new Date(g.created_at).toLocaleString()}</div>
            </li>
          ))}
          {!grievances.length && <li className="p-6 text-gray-500">No grievances filed.</li>}
        </ul>
      </div>
    </div>
  );
};

const CertificateTab = ({ workerId }) => {
  const [dates, setDates] = useState({ from: '', to: '' });
  const [cert, setCert] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const generate = async () => {
    if (!dates.from || !dates.to) return;
    setLoading(true); setError(''); setCert(null);
    try {
      const res = await fetch(`${API_PY}/certificate/${workerId}?from=${dates.from}&to=${dates.to}`);
      if (!res.ok) throw new Error("No verified shifts found in this range.");
      setCert(await res.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="print:hidden bg-white p-6 rounded shadow flex gap-4 items-end">
        <div>
          <label className="block text-sm font-medium mb-1">From Date</label>
          <input type="date" className="border rounded p-2" value={dates.from} onChange={e => setDates({...dates, from: e.target.value})} />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">To Date</label>
          <input type="date" className="border rounded p-2" value={dates.to} onChange={e => setDates({...dates, to: e.target.value})} />
        </div>
        <button onClick={generate} className="bg-blue-600 text-white px-6 py-2 rounded font-bold hover:bg-blue-700">Generate</button>
      </div>

      <ErrorAlert message={error} />
      {loading && <Spinner />}

      {cert && (
        <div className="bg-white p-10 rounded shadow print:shadow-none print:m-0 border-2 border-gray-200 print:border-none">
          <div className="text-center mb-8 border-b pb-8">
            <h1 className="text-4xl font-black text-gray-900 mb-2">FairGig</h1>
            <h2 className="text-2xl text-gray-600">Verified Income Certificate</h2>
          </div>
          
          <div className="mb-8 text-lg">
            <p><strong>Worker Name:</strong> {cert.worker_name}</p>
            <p><strong>Period:</strong> {cert.date_range_from} to {cert.date_range_to}</p>
            <p><strong>Verified Shifts Logged:</strong> {cert.shift_count}</p>
          </div>

          <table className="w-full text-left border-collapse mb-8">
            <thead>
              <tr className="bg-gray-100 text-gray-700 uppercase text-sm">
                <th className="p-4 border-b-2">Total Gross Earned</th>
                <th className="p-4 border-b-2">Platform Deductions</th>
                <th className="p-4 border-b-2 text-right">Net Income Verified</th>
              </tr>
            </thead>
            <tbody className="text-xl font-bold text-gray-800">
              <tr>
                <td className="p-4 border-b">Rs {cert.total_gross.toFixed(2)}</td>
                <td className="p-4 border-b text-red-600">- Rs {cert.total_deductions.toFixed(2)}</td>
                <td className="p-4 border-b text-right text-green-600">Rs {cert.total_net.toFixed(2)}</td>
              </tr>
            </tbody>
          </table>

          <div className="text-sm text-gray-500 text-center mt-12 print:mt-32">
            This document is generated directly from cryptographically verified platform shift data via the FairGig protocol.
          </div>

          <div className="mt-8 text-center print:hidden">
            <button onClick={() => window.print()} className="bg-gray-800 text-white px-6 py-2 rounded">Print Certificate</button>
          </div>
        </div>
      )}
    </div>
  );
};

// --- MAIN ROLE VIEWS ---

const WorkerView = ({ workerId }) => {
  const [tab, setTab] = useState('earnings');
  return (
    <div>
      <div className="border-b border-gray-200 mb-6 print:hidden">
        <nav className="-mb-px flex space-x-8">
          {[
            { id: 'earnings', label: 'My Earnings' },
            { id: 'log', label: 'Log Shift' },
            { id: 'grievances', label: 'Grievances' },
            { id: 'certificate', label: 'My Certificate' }
          ].map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`${tab === t.id ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'} whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm`}>
              {t.label}
            </button>
          ))}
        </nav>
      </div>
      {tab === 'earnings' && <EarningsTab workerId={workerId} />}
      {tab === 'log' && <LogShiftTab workerId={workerId} />}
      {tab === 'grievances' && <GrievancesTab workerId={workerId} />}
      {tab === 'certificate' && <CertificateTab workerId={workerId} />}
    </div>
  );
};

const VerifierView = () => {
  const [shifts, setShifts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchAll = async () => {
      try {
        const [r1, r2] = await Promise.all([fetch(`${API_PY}/shifts/1`), fetch(`${API_PY}/shifts/2`)]);
        const d1 = await r1.json(); const d2 = await r2.json();
        setShifts([...d1, ...d2].filter(s => s.verification_status === 'unverified' || s.verification_status === 'pending'));
      } finally { setLoading(false); }
    };
    fetchAll();
  }, []);

  const updateStatus = async (id, status) => {
    await fetch(`${API_PY}/shifts/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status })
    });
    setShifts(shifts.filter(s => s.id !== id));
  };

  if (loading) return <Spinner />;

  return (
    <div className="bg-white rounded shadow overflow-hidden">
      <h2 className="text-xl font-bold p-6 border-b">Pending Verifications</h2>
      <table className="min-w-full divide-y divide-gray-200">
        <thead className="bg-gray-50">
          <tr>
            {['Worker', 'Date', 'Platform', 'Hours', 'Gross', 'Net', 'Action'].map(h => (
              <th key={h} className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="bg-white divide-y divide-gray-200">
          {shifts.map(s => (
            <tr key={s.id}>
              <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">{s.worker_id}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{s.shift_date}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{s.platform}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{s.hours_worked}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{s.gross_earned}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm font-bold">{s.net_received}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm font-medium space-x-2">
                <button onClick={() => updateStatus(s.id, 'verified')} className="text-green-600 hover:text-green-900 border border-green-600 rounded px-2 py-1">Approve</button>
                <button onClick={() => updateStatus(s.id, 'flagged')} className="text-red-600 hover:text-red-900 border border-red-600 rounded px-2 py-1">Flag</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!shifts.length && <div className="p-6 text-gray-500 text-center">No pending shifts to verify.</div>}
    </div>
  );
};

const AdvocateView = () => {
  const [analytics, setAnalytics] = useState(null);
  const [grievances, setGrievances] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchData = async () => {
    try {
      const [aRes, gRes] = await Promise.all([fetch(`${API_PY}/analytics/advocate`), fetch(`${API_NODE}/grievances`)]);
      setAnalytics(await aRes.json()); setGrievances(await gRes.json());
    } finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, []);

  const updateGrievance = async (id, action, tagStr = null) => {
    const url = `${API_NODE}/grievances/${id}/${action}`;
    const payload = tagStr ? { tag: tagStr } : {};
    await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    fetchData(); // reload
  };

  const groupedGrievances = useMemo(() => {
    return grievances.reduce((acc, g) => {
      acc[g.category] = acc[g.category] || [];
      acc[g.category].push(g);
      return acc;
    }, {});
  }, [grievances]);

  if (loading) return <Spinner />;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded shadow">
          <h2 className="text-xl font-bold mb-4">Platform Commission Trends</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics?.commission_trends || []}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" />
                <YAxis label={{ value: 'Avg Comm %', angle: -90, position: 'insideLeft' }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="avg_commission_pct" fill="#8884d8" name="Avg Commission %" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white p-6 rounded shadow">
          <h2 className="text-xl font-bold text-red-600 mb-4">Vulnerability Flags (Income Drop > 20%)</h2>
          <div className="overflow-y-auto max-h-72">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50 sticky top-0">
                <tr><th className="px-4 py-2 text-left text-xs text-gray-500">Worker</th><th className="px-4 py-2 text-left text-xs text-gray-500">Drop</th><th className="px-4 py-2 text-left text-xs text-gray-500">Last Mo</th><th className="px-4 py-2 text-left text-xs text-gray-500">This Mo</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {analytics?.vulnerability_flags.map((f, i) => (
                  <tr key={i}>
                    <td className="px-4 py-2 text-sm">{f.name} (ID: {f.worker_id})</td>
                    <td className="px-4 py-2 text-sm text-red-600 font-bold">{f.drop_pct.toFixed(1)}%</td>
                    <td className="px-4 py-2 text-sm">{f.last_month}</td>
                    <td className="px-4 py-2 text-sm">{f.this_month}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="bg-gray-50 p-6 rounded shadow border">
        <h2 className="text-2xl font-bold mb-6">Grievance Board</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {Object.entries(groupedGrievances).map(([category, items]) => (
            <div key={category} className="bg-white rounded shadow p-4 border-t-4 border-blue-500">
              <h3 className="font-bold text-lg uppercase tracking-wide mb-4 text-gray-700">{category.replace('_', ' ')}</h3>
              <div className="space-y-4 max-h-96 overflow-y-auto pr-2">
                {items.map(g => (
                  <div key={g.id} className="border border-gray-200 rounded p-3 text-sm flex flex-col">
                    <div className="flex justify-between mb-2"><span className="font-bold">{g.platform}</span><Badge text={g.status} /></div>
                    <p className="text-gray-600 mb-3">{g.description}</p>
                    {g.tag && <div className="mb-2"><span className="bg-gray-200 text-gray-700 text-xs px-2 py-1 rounded">Tag: {g.tag}</span></div>}
                    
                    <div className="mt-auto pt-3 border-t flex flex-wrap gap-2 items-center">
                      {g.status === 'open' && <button onClick={() => updateGrievance(g.id, 'escalate')} className="text-xs bg-purple-100 text-purple-700 px-2 py-1 rounded hover:bg-purple-200">Escalate</button>}
                      {g.status !== 'resolved' && <button onClick={() => updateGrievance(g.id, 'resolve')} className="text-xs bg-green-100 text-green-700 px-2 py-1 rounded hover:bg-green-200">Resolve</button>}
                      <div className="flex-grow"></div>
                      <input type="text" placeholder="Add Tag..." className="border rounded px-2 py-1 text-xs w-20" onKeyDown={e => { if (e.key === 'Enter') { updateGrievance(g.id, 'tag', e.target.value); e.target.value=''; } }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// --- MAIN APP ---
export default function App() {
  const [currentUser, setCurrentUser] = useState(USERS[0]);

  return (
    <div className="min-h-screen bg-gray-100 font-sans text-gray-900">
      <header className="bg-white shadow print:hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-blue-600 rounded flex items-center justify-center text-white font-black text-xl">F</div>
            <h1 className="text-2xl font-black tracking-tight text-gray-900">FairGig</h1>
          </div>
          <div className="flex items-center">
            <span className="mr-3 text-sm font-medium text-gray-500">View as:</span>
            <select 
              className="block pl-3 pr-10 py-2 text-base border-gray-300 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm rounded-md bg-gray-50 border"
              value={currentUser.id}
              onChange={(e) => setCurrentUser(USERS.find(u => u.id === parseInt(e.target.value)))}
            >
              {USERS.map(u => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}
            </select>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 print:p-0 print:m-0">
        {currentUser.role === 'worker' && <WorkerView workerId={currentUser.id} />}
        {currentUser.role === 'verifier' && <VerifierView />}
        {currentUser.role === 'advocate' && <AdvocateView />}
      </main>
    </div>
  );
}