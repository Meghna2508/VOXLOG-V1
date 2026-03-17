import React, { useState, useEffect, useRef } from 'react';
import { 
  Mic, 
  Square, 
  Send, 
  LogOut, 
  ClipboardList, 
  AlertCircle, 
  CheckCircle2, 
  Clock, 
  User as UserIcon,
  LayoutDashboard,
  History,
  ShieldAlert,
  ChevronRight,
  Mail,
  MessageSquare,
  Loader2,
  UserPlus,
  Users,
  Phone,
  Database
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { processShiftLog, queryShiftLogs } from './services/gemini';

// Utility for tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// --- Types ---
type Role = 'Manager' | 'Employee';

interface User {
  uid: string;
  employeeId: string;
  name: string;
  role: Role;
  phone?: string;
  email: string;
}

interface AIStructuredData {
  shift_summary: string;
  structured_log: {
    issues: string[];
    actions: string[];
    pending: string[];
  };
  smart_routing: {
    maintenance: boolean;
    inventory: boolean;
    management: boolean;
    next_shift: boolean;
  };
  severity_level: 'Low' | 'Medium' | 'High' | 'Critical';
  tags: string[];
}

interface ShiftLog {
  _id?: string;
  timestamp: string;
  senderId: string;
  senderName: string;
  rawTranscript: string;
  aiStructuredData: AIStructuredData;
  notifiedPersonnel: Array<{ name: string; role: string; deliveryChannel: string }>;
}

// --- Mock Data ---
const INITIAL_LOGS: ShiftLog[] = [
  {
    _id: '1',
    timestamp: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
    senderId: 'E001',
    senderName: 'John Doe',
    rawTranscript: "Completed routine inspection of Conveyor Belt 4. Found minor wear on the primary drive belt. Applied lubricant. Operations normal.",
    aiStructuredData: {
      shift_summary: "Routine inspection of Conveyor Belt 4 completed with minor maintenance.",
      structured_log: {
        issues: ["Minor wear on primary drive belt"],
        actions: ["Applied lubricant", "Completed inspection"],
        pending: ["Monitor drive belt wear in next shift"]
      },
      smart_routing: { maintenance: true, inventory: false, management: false, next_shift: true },
      severity_level: "Low",
      tags: ["conveyor", "maintenance", "routine"]
    },
    notifiedPersonnel: [
      { name: "Maintenance Team", role: "Technician", deliveryChannel: "System" }
    ]
  }
];

// --- Components ---

const SeverityBadge = ({ level }: { level: AIStructuredData['severity_level'] }) => {
  const colors = {
    Low: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
    Medium: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
    High: 'bg-orange-500/20 text-orange-400 border-orange-500/30',
    Critical: 'bg-red-500/20 text-red-400 border-red-500/30',
  };

  return (
    <span className={cn("px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-tighter border", colors[level])}>
      {level}
    </span>
  );
};

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [logs, setLogs] = useState<ShiftLog[]>(INITIAL_LOGS);
  const [isRecording, setIsRecording] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [draftEntries, setDraftEntries] = useState<string[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [view, setView] = useState<'dashboard' | 'history' | 'system'>('dashboard');
  const [selectedLog, setSelectedLog] = useState<ShiftLog | null>(null);
  const [loginId, setLoginId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [selectedRecipientId, setSelectedRecipientId] = useState('');
  const [showSuccess, setShowSuccess] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);

  // Registration state
  const [regName, setRegName] = useState('');
  const [regEmpId, setRegEmpId] = useState('');
  const [regRole, setRegRole] = useState<Role>('Employee');

  // Personnel Form State
  const [newUser, setNewUser] = useState({ name: '', employeeId: '', email: '', phone: '', password: '', role: 'Employee' as Role });

  // Auth Listener
  useEffect(() => {
    const savedUser = localStorage.getItem('voxlog_user');
    if (savedUser) {
      setUser(JSON.parse(savedUser));
    }
    setAuthLoading(false);
  }, []);

  // Sync Logs from API
  useEffect(() => {
    if (!user) return;
    
    const fetchLogs = async () => {
      try {
        const response = await fetch('/api/logs');
        if (response.ok) {
          const data = await response.json();
          setLogs(data.length > 0 ? data : INITIAL_LOGS);
        }
      } catch (err) {
        console.error("Failed to fetch logs:", err);
      }
    };

    fetchLogs();
    const interval = setInterval(fetchLogs, 10000); // Poll every 10s

    return () => clearInterval(interval);
  }, [user]);

  // Sync All Users (for Managers)
  useEffect(() => {
    if (user?.role !== 'Manager') return;

    const fetchProfiles = async () => {
      try {
        const response = await fetch('/api/users');
        if (response.ok) {
          const data = await response.json();
          setAllUsers(data);
        }
      } catch (err) {
        console.error("Failed to fetch users:", err);
      }
    };

    fetchProfiles();
    const interval = setInterval(fetchProfiles, 30000); // Poll every 30s

    return () => clearInterval(interval);
  }, [user]);

  // Load draft entries when user logs in
  useEffect(() => {
    if (user) {
      const savedDrafts = localStorage.getItem(`voxlog_draft_${user.employeeId}`);
      if (savedDrafts) {
        setDraftEntries(JSON.parse(savedDrafts));
      } else {
        setDraftEntries([]);
      }
    }
  }, [user]);

  // Save draft entries whenever they change
  useEffect(() => {
    if (user) {
      localStorage.setItem(`voxlog_draft_${user.employeeId}`, JSON.stringify(draftEntries));
    }
  }, [draftEntries, user]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ employeeId: loginId, password: loginPassword })
      });

      if (response.ok) {
        const userData = await response.json();
        setUser(userData);
        localStorage.setItem('voxlog_user', JSON.stringify(userData));
      } else {
        const error = await response.json();
        setLoginError(error.error || "Login failed");
      }
    } catch (err) {
      setLoginError("Connection failed. Please try again.");
    }
  };

  const handleLogout = () => {
    setUser(null);
    localStorage.removeItem('voxlog_user');
    setView('dashboard');
  };

  const startRecording = () => {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
      alert("Speech recognition not supported in this browser.");
      return;
    }

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onstart = () => setIsRecording(true);
    recognition.onend = () => setIsRecording(false);
    recognition.onresult = (event: any) => {
      let currentTranscript = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        currentTranscript += event.results[i][0].transcript;
      }
      setTranscript(currentTranscript);
    };

    recognition.start();
    (window as any).recognition = recognition;
  };

  const stopRecording = () => {
    if ((window as any).recognition) {
      (window as any).recognition.stop();
    }
  };

  const addToDraft = () => {
    if (!transcript.trim()) return;
    setDraftEntries(prev => [...prev, transcript.trim()]);
    setTranscript('');
    alert("Entry added to shift draft. You can add more or finalize later.");
  };

  const finalizeShiftReport = async () => {
    if (draftEntries.length === 0 && !transcript.trim()) {
      alert("No entries to finalize.");
      return;
    }

    const combinedTranscript = [...draftEntries, transcript.trim()].filter(Boolean).join('\n---\n');
    if (!combinedTranscript || !user) return;
    
    setIsProcessing(true);
    try {
      const aiData = await processShiftLog(combinedTranscript);
      
      const newLog: any = {
        timestamp: new Date().toISOString(),
        senderId: user.employeeId,
        senderName: user.name,
        rawTranscript: combinedTranscript,
        aiStructuredData: aiData,
        notifiedPersonnel: []
      };

      // Simulate routing notifications
      const recipient = allUsers.find(u => u.employeeId === selectedRecipientId);
      if (recipient) {
        newLog.notifiedPersonnel.push({ 
          name: recipient.name, 
          role: recipient.role, 
          deliveryChannel: recipient.email ? "Email" : "System" 
        });
      } else {
        newLog.notifiedPersonnel.push({ name: "Next Shift Supervisor", role: "Supervisor", deliveryChannel: "Email" });
      }

      const response = await fetch('/api/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newLog)
      });
      
      if (!response.ok) {
        alert("Failed to save log to database.");
        return;
      }
      
      const savedLog = await response.json();
      setLogs(prev => [savedLog, ...prev]);
      
      setDraftEntries([]);
      setTranscript('');
      setSelectedRecipientId('');
      localStorage.removeItem(`voxlog_draft_${user.employeeId}`);
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 5000);
    } catch (error) {
      console.error(error);
      alert("Failed to process log with AI.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleAddPersonnel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUser.name || !newUser.employeeId) return;
    
    try {
      const response = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...newUser, uid: Math.random().toString(36).substring(7) })
      });

      if (response.ok) {
        const createdUser = await response.json();
        setAllUsers(prev => [...prev, createdUser]);
        setNewUser({ name: '', employeeId: '', email: '', phone: '', password: '', role: 'Employee' });
        alert("Personnel added successfully.");
      } else {
        const error = await response.json();
        alert(error.error || "Failed to add personnel");
      }
    } catch (err) {
      alert("Connection failed");
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center font-sans">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="w-12 h-12 text-cyan-500 animate-spin" />
          <p className="text-xs font-black uppercase tracking-widest text-white/40">Initializing Terminal...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center p-6 font-sans selection:bg-cyan-500/30">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-cyan-500/10 blur-[120px] rounded-full" />
          <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-500/10 blur-[120px] rounded-full" />
        </div>

        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md relative z-10"
        >
          <div className="bg-white/5 border border-white/10 rounded-3xl p-8 backdrop-blur-xl shadow-2xl">
            <div className="flex flex-col items-center mb-10">
              <div className="w-16 h-16 bg-cyan-500 rounded-2xl flex items-center justify-center shadow-[0_0_30px_rgba(0,242,255,0.3)] mb-6">
                <ClipboardList className="w-8 h-8 text-black" />
              </div>
              <h1 className="text-3xl font-black text-white tracking-tighter uppercase italic">VoxLog <span className="text-cyan-400 not-italic">v1.0</span></h1>
              <p className="text-white/40 text-[10px] uppercase tracking-[0.3em] font-bold mt-2">Industrial Voice Intelligence</p>
            </div>

            <form onSubmit={handleLogin} className="space-y-6">
              <div>
                <label className="text-[10px] uppercase tracking-widest font-bold text-white/40 block mb-2 ml-1">Employee ID</label>
                <div className="relative">
                  <UserIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
                  <input 
                    type="text" 
                    required
                    value={loginId}
                    onChange={(e) => setLoginId(e.target.value.toUpperCase())}
                    placeholder="E.G. E001"
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-12 py-4 text-white placeholder:text-white/10 focus:outline-none focus:border-cyan-500/50 transition-all font-mono tracking-widest"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] uppercase tracking-widest font-bold text-white/40 block mb-2 ml-1">Access Key</label>
                <div className="relative">
                  <ShieldAlert className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
                  <input 
                    type="password" 
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-12 py-4 text-white placeholder:text-white/10 focus:outline-none focus:border-cyan-500/50 transition-all"
                  />
                </div>
              </div>

              {loginError && (
                <div className="bg-red-500/10 border border-red-500/20 p-4 rounded-xl flex items-center gap-3">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <p className="text-xs text-red-400 font-medium leading-tight">{loginError}</p>
                </div>
              )}

              <button 
                type="submit"
                className="w-full py-4 bg-white text-black font-black rounded-xl hover:bg-cyan-400 transition-all uppercase tracking-widest text-sm shadow-[0_10px_20px_rgba(0,0,0,0.3)]"
              >
                Initialize Session
              </button>
            </form>


            <div className="mt-8 pt-8 border-t border-white/5 text-center">
              <p className="text-[10px] text-white/20 uppercase tracking-widest font-bold">Secure Industrial Terminal — Supabase Auth</p>
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white font-sans selection:bg-cyan-500/30">
      {/* Sidebar - Desktop only */}
      <aside className="fixed left-0 top-0 bottom-0 w-64 bg-black border-r border-white/5 hidden md:flex flex-col z-40">
        <div className="p-6 mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-cyan-500 rounded-xl flex items-center justify-center shadow-[0_0_20px_rgba(0,242,255,0.2)]">
              <ClipboardList className="w-6 h-6 text-black" />
            </div>
            <div>
              <h2 className="text-lg font-black tracking-tighter italic">VoxLog</h2>
              <p className="text-[8px] text-white/40 uppercase tracking-widest font-bold">Terminal v1.0</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 px-4 space-y-2">
          <SidebarItem 
            icon={<LayoutDashboard />} 
            label="Dashboard" 
            active={view === 'dashboard'} 
            onClick={() => setView('dashboard')} 
          />
          <SidebarItem 
            icon={<History />} 
            label="Shift History" 
            active={view === 'history'} 
            onClick={() => setView('history')} 
          />
          {user.role === 'Manager' && (
            <SidebarItem 
              icon={<Database />} 
              label="System" 
              active={view === 'system'} 
              onClick={() => setView('system')} 
            />
          )}
        </nav>

        <div className="p-4 mt-auto border-t border-white/5">
          <div className="bg-white/5 rounded-2xl p-4 mb-4">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-8 h-8 bg-white/10 rounded-lg flex items-center justify-center">
                <UserIcon className="w-4 h-4 text-white/60" />
              </div>
              <div className="overflow-hidden">
                <p className="text-xs font-bold truncate">{user.name}</p>
                <p className="text-[10px] text-white/40 uppercase tracking-widest font-bold">{user.role}</p>
              </div>
            </div>
            <div className="text-[9px] font-mono text-cyan-500/60 bg-cyan-500/5 px-2 py-1 rounded border border-cyan-500/10">
              ID: {user.employeeId}
            </div>
          </div>
        </div>
      </aside>

      {/* Bottom Navigation - Mobile only */}
      <nav className="fixed bottom-0 left-0 right-0 bg-black/80 backdrop-blur-xl border-t border-white/10 flex items-center justify-around p-4 z-40 md:hidden">
        <button 
          onClick={() => setView('dashboard')}
          className={cn("flex flex-col items-center gap-1", view === 'dashboard' ? "text-cyan-400" : "text-white/40")}
        >
          <LayoutDashboard className="w-6 h-6" />
          <span className="text-[8px] font-bold uppercase tracking-widest">Dash</span>
        </button>
        <button 
          onClick={() => setView('history')}
          className={cn("flex flex-col items-center gap-1", view === 'history' ? "text-cyan-400" : "text-white/40")}
        >
          <History className="w-6 h-6" />
          <span className="text-[8px] font-bold uppercase tracking-widest">History</span>
        </button>
        {user.role === 'Manager' && (
          <button 
            onClick={() => setView('system')}
            className={cn("flex flex-col items-center gap-1", view === 'system' ? "text-cyan-400" : "text-white/40")}
          >
            <Database className="w-6 h-6" />
            <span className="text-[8px] font-bold uppercase tracking-widest">System</span>
          </button>
        )}
        <button 
          onClick={handleLogout}
          className="flex flex-col items-center gap-1 text-red-500/60"
        >
          <LogOut className="w-6 h-6" />
          <span className="text-[8px] font-bold uppercase tracking-widest">Exit</span>
        </button>
      </nav>

      {/* Main Content */}
      <main className="pl-0 md:pl-64 min-h-screen pb-24 md:pb-0">
        <header className="h-20 border-b border-white/5 flex items-center justify-between px-4 md:px-8 bg-black/50 backdrop-blur-md sticky top-0 z-30">
          <div className="flex items-center gap-3 md:gap-4">
            <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse shadow-[0_0_10px_rgba(16,185,129,0.5)]" />
            <h2 className="text-[10px] md:text-xs font-black uppercase tracking-[0.2em] md:tracking-[0.3em] text-white/60">System Online</h2>
          </div>
          <div className="flex items-center gap-3 md:gap-6">
            <button 
              onClick={handleLogout}
              className="hidden md:flex items-center gap-2 px-4 py-2 bg-red-500/10 border border-red-500/20 text-red-500 rounded-xl hover:bg-red-500/20 transition-all group"
            >
              <LogOut className="w-4 h-4 group-hover:rotate-180 transition-transform duration-500" />
              <span className="text-[10px] font-black uppercase tracking-widest">Terminate</span>
            </button>
            <div className="text-right">
              <p className="text-[8px] md:text-[10px] font-bold text-white/40 uppercase tracking-widest">Current Shift</p>
              <p className="text-[10px] md:text-xs font-mono text-white/80">06:00 - 18:00</p>
            </div>
            <div className="w-px h-8 bg-white/10 hidden sm:block" />
            <Clock className="w-5 h-5 text-white/20 hidden sm:block" />
          </div>
        </header>

        <div className="p-4 md:p-8 max-w-7xl mx-auto">
          {view === 'dashboard' && (
            <div className="space-y-8">
              {/* Welcome Banner */}
              <div className="relative overflow-hidden bg-gradient-to-r from-cyan-500 to-blue-600 rounded-2xl md:rounded-[2rem] p-6 md:p-10 shadow-2xl">
                <div className="absolute top-0 right-0 w-1/2 h-full opacity-10 pointer-events-none">
                  <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-white via-transparent to-transparent" />
                </div>
                <div className="relative z-10">
                  <h1 className="text-2xl md:text-5xl font-black text-black tracking-tighter mb-2 uppercase italic">Welcome back, {user.name.split(' ')[0]}</h1>
                  <p className="text-black/60 font-bold uppercase tracking-widest text-[8px] md:text-xs">Operational Status: <span className="text-black">Nominal</span> // Shift: <span className="text-black">Active</span></p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Voice Input Section */}
                <div className="lg:col-span-2 space-y-6 md:space-y-8">
                  <section className="bg-white/5 border border-white/10 rounded-2xl md:rounded-[2.5rem] p-6 md:p-8 relative overflow-hidden">
                    <div className="flex items-center justify-between mb-6 md:mb-8">
                      <div>
                        <h3 className="text-lg md:text-xl font-black uppercase tracking-tight italic">Voice Log Entry</h3>
                        <p className="text-[10px] md:text-xs text-white/40 font-bold uppercase tracking-widest">Real-time Audio Processing</p>
                      </div>
                      <div className={cn(
                        "w-10 h-10 md:w-12 md:h-12 rounded-xl md:rounded-2xl flex items-center justify-center transition-all duration-500",
                        isRecording ? "bg-red-500 animate-pulse shadow-[0_0_30px_rgba(239,68,68,0.4)]" : "bg-white/10"
                      )}>
                        <Mic className={cn("w-5 h-5 md:w-6 md:h-6", isRecording ? "text-white" : "text-white/40")} />
                      </div>
                    </div>

                    <div className="min-h-[150px] md:min-h-[200px] bg-black/40 border border-white/5 rounded-2xl md:rounded-3xl p-4 md:p-6 mb-6 md:mb-8 relative group flex flex-col">
                      {!transcript && !isRecording && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center text-white/10 pointer-events-none p-4 text-center">
                          <Mic className="w-8 h-8 md:w-12 md:h-12 mb-4 opacity-20" />
                          <p className="text-[10px] md:text-xs font-bold uppercase tracking-widest">Record or Type Shift Notes</p>
                        </div>
                      )}
                      <textarea 
                        value={transcript}
                        onChange={(e) => setTranscript(e.target.value)}
                        disabled={isRecording || isProcessing}
                        placeholder={isRecording ? "Listening..." : ""}
                        className="flex-1 bg-transparent text-sm md:text-lg leading-relaxed text-white/80 font-medium italic resize-none focus:outline-none placeholder:text-white/20"
                      />
                      {isRecording && (
                        <div className="absolute bottom-6 right-6 flex gap-1">
                          {[1,2,3,4].map(i => (
                            <motion.div 
                              key={i}
                              animate={{ height: [4, 12, 4] }}
                              transition={{ repeat: Infinity, duration: 0.5, delay: i * 0.1 }}
                              className="w-1 bg-cyan-500 rounded-full"
                            />
                          ))}
                        </div>
                      )}
                      {transcript && !isRecording && !isProcessing && (
                        <button 
                          onClick={() => setTranscript('')}
                          className="absolute top-4 right-4 p-2 text-white/20 hover:text-white/60 transition-colors"
                          title="Clear Text"
                        >
                          <Square className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row gap-4">
                      {!isRecording ? (
                        <button 
                          onClick={startRecording}
                          disabled={isProcessing}
                          className="flex-1 py-4 bg-cyan-500 text-black font-black rounded-2xl hover:bg-cyan-400 transition-all uppercase tracking-widest text-sm flex items-center justify-center gap-3 shadow-lg disabled:opacity-50"
                        >
                          <Mic className="w-5 h-5" /> Start Recording
                        </button>
                      ) : (
                        <button 
                          onClick={stopRecording}
                          className="flex-1 py-4 bg-red-500 text-white font-black rounded-2xl hover:bg-red-400 transition-all uppercase tracking-widest text-sm flex items-center justify-center gap-3 shadow-lg"
                        >
                          <Square className="w-5 h-5" /> Stop Recording
                        </button>
                      )}
                      
                      <button 
                        onClick={addToDraft}
                        disabled={!transcript || isRecording || isProcessing}
                        className="flex-1 py-4 bg-white/10 border border-white/10 text-white font-black rounded-2xl hover:bg-white/20 transition-all uppercase tracking-widest text-sm flex items-center justify-center gap-3 disabled:opacity-30"
                      >
                        <ClipboardList className="w-5 h-5" /> Add to Draft
                      </button>
                    </div>

                    {(draftEntries.length > 0 || (transcript && !isRecording)) && (
                      <div className="mt-8 pt-8 border-t border-white/5">
                        <div className="flex items-center justify-between mb-4">
                          <h4 className="text-[10px] font-black uppercase tracking-widest text-white/40">Current Shift Draft ({draftEntries.length} entries)</h4>
                          {draftEntries.length > 0 && (
                            <button 
                              onClick={() => setDraftEntries([])}
                              className="text-[10px] font-bold uppercase tracking-widest text-red-400 hover:text-red-300 transition-colors"
                            >
                              Clear All
                            </button>
                          )}
                        </div>
                        <div className="space-y-3 mb-8">
                          {draftEntries.map((entry, i) => (
                            <div key={i} className="p-4 bg-white/5 border border-white/5 rounded-xl text-xs text-white/60 italic flex justify-between items-start gap-4">
                              <p>"{entry}"</p>
                              <button onClick={() => setDraftEntries(prev => prev.filter((_, idx) => idx !== i))} className="text-white/20 hover:text-red-400 transition-colors">
                                <Square className="w-3 h-3 rotate-45" />
                              </button>
                            </div>
                          ))}
                        </div>

                        <div className="mb-6">
                          <label className="text-[10px] uppercase tracking-widest font-bold text-white/40 block mb-2 ml-1">Notify Personnel</label>
                          <select 
                            value={selectedRecipientId}
                            onChange={(e) => setSelectedRecipientId(e.target.value)}
                            className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500/50"
                          >
                            <option value="">Select Recipient (Optional)</option>
                            {allUsers.filter(u => u.employeeId !== user.employeeId).map(u => (
                              <option key={u.employeeId} value={u.employeeId}>{u.name} ({u.role})</option>
                            ))}
                          </select>
                        </div>

                        <button 
                          onClick={finalizeShiftReport}
                          disabled={isProcessing || (draftEntries.length === 0 && !transcript)}
                          className="w-full py-4 bg-emerald-500 text-black font-black rounded-2xl hover:bg-emerald-400 transition-all uppercase tracking-widest text-sm flex items-center justify-center gap-3 shadow-[0_10px_30px_rgba(16,185,129,0.3)] disabled:opacity-30"
                        >
                          {isProcessing ? (
                            <>
                              <Loader2 className="w-5 h-5 animate-spin" /> Finalizing & Notifying...
                            </>
                          ) : (
                            <>
                              <Send className="w-5 h-5" /> Finalize & Send Shift Report
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </section>

                  {/* Recent Logs Preview */}
                  <section>
                    <div className="flex items-center justify-between mb-6 px-2">
                      <h3 className="text-xs font-black uppercase tracking-[0.3em] text-white/40">Recent Shift Logs</h3>
                      <button onClick={() => setView('history')} className="text-[10px] font-bold uppercase tracking-widest text-cyan-500 hover:text-cyan-400 transition-colors">View All History</button>
                    </div>
                    <div className="space-y-4">
                      {logs
                        .filter(l => user.role === 'Manager' || l.senderId === user.employeeId)
                        .slice(0, 3)
                        .map((log) => (
                          <div key={log._id}>
                            <LogCard log={log} onClick={() => setSelectedLog(log)} />
                          </div>
                        ))}
                    </div>
                  </section>
                </div>

                {/* Sidebar Stats */}
                <div className="space-y-8">
                  <div className="bg-white/5 border border-white/10 rounded-[2rem] p-8">
                    <h3 className="text-xs font-black uppercase tracking-widest text-white/40 mb-6">Shift Metrics</h3>
                    <div className="space-y-6">
                      <StatItem 
                        label="Logs Recorded" 
                        value={logs.filter(l => user.role === 'Manager' || l.senderId === user.employeeId).length.toString()} 
                        icon={<ClipboardList className="text-cyan-400" />} 
                      />
                      <StatItem 
                        label="Critical Issues" 
                        value={logs.filter(l => (user.role === 'Manager' || l.senderId === user.employeeId) && l.aiStructuredData.severity_level === 'Critical').length.toString()} 
                        icon={<AlertCircle className="text-red-400" />} 
                      />
                      <StatItem 
                        label="Actions Pending" 
                        value={logs
                          .filter(l => user.role === 'Manager' || l.senderId === user.employeeId)
                          .reduce((acc, l) => acc + l.aiStructuredData.structured_log.pending.length, 0).toString()} 
                        icon={<Clock className="text-amber-400" />} 
                      />
                    </div>
                  </div>

                  <div className="bg-emerald-500/5 border border-emerald-500/10 rounded-[2rem] p-8">
                    <div className="flex items-center gap-3 mb-4">
                      <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      <h3 className="text-xs font-black uppercase tracking-widest text-emerald-400">Smart Routing Active</h3>
                    </div>
                    <p className="text-xs text-white/40 leading-relaxed font-medium">AI is currently monitoring logs for maintenance, safety, and inventory triggers.</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {view === 'history' && (
            <div className="space-y-8">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h1 className="text-4xl font-black tracking-tighter uppercase italic">Shift History</h1>
                  <p className="text-xs text-white/40 font-bold uppercase tracking-widest">Comprehensive Operational Audit</p>
                </div>
                <div className="flex gap-2">
                  <button className="px-4 py-2 bg-white/5 border border-white/10 rounded-lg text-[10px] font-bold uppercase tracking-widest hover:bg-white/10 transition-all">Export CSV</button>
                  <button className="px-4 py-2 bg-white/5 border border-white/10 rounded-lg text-[10px] font-bold uppercase tracking-widest hover:bg-white/10 transition-all">Filter</button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4">
                {logs
                  .filter(l => user.role === 'Manager' || l.senderId === user.employeeId)
                  .map((log) => (
                    <div key={log._id}>
                      <LogCard log={log} onClick={() => setSelectedLog(log)} />
                    </div>
                  ))}
              </div>
            </div>
          )}

          {view === 'system' && user.role === 'Manager' && (
            <div className="space-y-8">
              <h1 className="text-4xl font-black tracking-tighter uppercase italic">System Management</h1>
              
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Add Personnel Form */}
                <div className="lg:col-span-1">
                  <div className="bg-white/5 border border-white/10 rounded-[2rem] p-8 sticky top-28">
                    <h3 className="text-sm font-black uppercase tracking-widest text-white/40 mb-6 flex items-center gap-2">
                      <UserPlus className="w-4 h-4" /> Add Personnel
                    </h3>
                    <form onSubmit={handleAddPersonnel} className="space-y-4">
                      <div>
                        <label className="text-[10px] uppercase tracking-widest font-bold text-white/40 block mb-1 ml-1">Full Name</label>
                        <input 
                          type="text" 
                          required
                          value={newUser.name}
                          onChange={(e) => setNewUser(prev => ({ ...prev, name: e.target.value }))}
                          className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500/50"
                          placeholder="John Smith"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="text-[10px] uppercase tracking-widest font-bold text-white/40 block mb-1 ml-1">Emp ID</label>
                          <input 
                            type="text" 
                            required
                            value={newUser.employeeId}
                            onChange={(e) => setNewUser(prev => ({ ...prev, employeeId: e.target.value.toUpperCase() }))}
                            className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500/50 font-mono"
                            placeholder="E002"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] uppercase tracking-widest font-bold text-white/40 block mb-1 ml-1">Role</label>
                          <select 
                            value={newUser.role}
                            onChange={(e) => setNewUser(prev => ({ ...prev, role: e.target.value as Role }))}
                            className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500/50"
                          >
                            <option value="Employee">Employee</option>
                            <option value="Manager">Manager</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label className="text-[10px] uppercase tracking-widest font-bold text-white/40 block mb-1 ml-1">Email</label>
                        <input 
                          type="email" 
                          value={newUser.email}
                          onChange={(e) => setNewUser(prev => ({ ...prev, email: e.target.value }))}
                          className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500/50"
                          placeholder="john@industrial.com"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] uppercase tracking-widest font-bold text-white/40 block mb-1 ml-1">Phone</label>
                        <input 
                          type="tel" 
                          value={newUser.phone}
                          onChange={(e) => setNewUser(prev => ({ ...prev, phone: e.target.value }))}
                          className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500/50"
                          placeholder="+1..."
                        />
                      </div>
                      <div>
                        <label className="text-[10px] uppercase tracking-widest font-bold text-white/40 block mb-1 ml-1">Initial Password</label>
                        <input 
                          type="text" 
                          required
                          value={newUser.password}
                          onChange={(e) => setNewUser(prev => ({ ...prev, password: e.target.value }))}
                          className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500/50"
                          placeholder="••••••••"
                        />
                      </div>
                      <button 
                        type="submit"
                        className="w-full py-4 bg-cyan-500 text-black font-black rounded-xl hover:bg-cyan-400 transition-all uppercase tracking-widest text-xs mt-4"
                      >
                        Register Personnel
                      </button>
                    </form>
                  </div>
                </div>

                <div className="lg:col-span-2 space-y-8">
                  <div className="bg-white/5 border border-white/10 rounded-[2rem] p-8">
                    <h3 className="text-sm font-black uppercase tracking-widest text-white/40 mb-6 flex items-center gap-2">
                      <Users className="w-4 h-4" /> Personnel Directory ({allUsers.length})
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {allUsers.map(u => (
                        <div key={u.employeeId} className="flex items-center justify-between p-4 bg-black/40 border border-white/5 rounded-2xl group hover:border-cyan-500/30 transition-all">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-white/5 rounded-xl flex items-center justify-center group-hover:bg-cyan-500/10 transition-colors">
                              <UserIcon className="w-5 h-5 text-white/40 group-hover:text-cyan-400" />
                            </div>
                            <div>
                              <p className="text-sm font-bold">{u.name}</p>
                              <p className="text-[10px] text-white/40 uppercase tracking-widest font-bold">{u.role} // {u.employeeId}</p>
                            </div>
                          </div>
                          <div className="flex gap-1">
                            {u.phone && <button className="p-2 text-white/20 hover:text-cyan-400 transition-colors" title={u.phone}><Phone className="w-4 h-4" /></button>}
                            {u.email && <button className="p-2 text-white/20 hover:text-cyan-400 transition-colors" title={u.email}><Mail className="w-4 h-4" /></button>}
                            {u.employeeId !== 'M001' && (
                              <button 
                                onClick={() => {
                                  if (confirm(`Remove ${u.name}?`)) {
                                    setAllUsers(prev => prev.filter(user => user.employeeId !== u.employeeId));
                                  }
                                }}
                                className="p-2 text-white/10 hover:text-red-400 transition-colors"
                              >
                                <Square className="w-4 h-4 rotate-45" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white/5 border border-white/10 rounded-[2rem] p-8">
                    <h3 className="text-sm font-black uppercase tracking-widest text-white/40 mb-6 flex items-center gap-2">
                      <Database className="w-4 h-4" /> Local Storage
                    </h3>
                    <div className="space-y-4">
                      <div className="p-6 bg-black/40 border border-white/5 rounded-2xl">
                        <p className="text-xs text-white/40 mb-2 uppercase tracking-widest font-bold">Storage Usage</p>
                        <div className="h-2 bg-white/5 rounded-full overflow-hidden mb-2">
                          <div className="h-full bg-cyan-500 w-[12%]" />
                        </div>
                        <p className="text-[10px] font-mono text-white/20">Approx. 45KB / 5MB (Local Storage)</p>
                      </div>
                      <button 
                        onClick={() => {
                          if (confirm("Wipe all local data? This cannot be undone.")) {
                            localStorage.clear();
                            window.location.reload();
                          }
                        }}
                        className="w-full py-4 bg-red-500/10 border border-red-500/20 text-red-400 font-black rounded-xl hover:bg-red-500/20 transition-all uppercase tracking-widest text-xs"
                      >
                        Purge Local Database
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Log Detail Modal */}
      <AnimatePresence>
        {selectedLog && (
          <LogDetailModal log={selectedLog} onClose={() => setSelectedLog(null)} />
        )}
      </AnimatePresence>

      {/* Success Notification */}
      <AnimatePresence>
        {showSuccess && (
          <motion.div 
            initial={{ opacity: 0, y: 50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[200] bg-emerald-500 text-black px-8 py-4 rounded-2xl shadow-2xl flex items-center gap-4 font-black uppercase tracking-widest text-sm"
          >
            <CheckCircle2 className="w-6 h-6" />
            Shift Report Sent Successfully
          </motion.div>
        )}
      </AnimatePresence>

      {/* AI Chatbot */}
      <ManagerChatbot logs={logs.filter(l => user.role === 'Manager' || l.senderId === user.employeeId)} />
    </div>
  );
}

function SidebarItem({ icon, label, active, onClick }: { icon: React.ReactNode, label: string, active?: boolean, onClick: () => void }) {
  return (
    <button 
      onClick={onClick}
      className={cn(
        "w-full flex items-center justify-center md:justify-start gap-4 p-4 rounded-2xl transition-all group relative",
        active ? "bg-cyan-500 text-black shadow-[0_10px_20px_rgba(0,242,255,0.2)]" : "text-white/40 hover:text-white hover:bg-white/5"
      )}
    >
      <div className={cn("transition-transform duration-500", active ? "scale-110" : "group-hover:scale-110")}>
        {React.cloneElement(icon as React.ReactElement, { className: "w-6 h-6" })}
      </div>
      <span className="hidden md:block text-xs font-black uppercase tracking-widest">{label}</span>
      {active && <div className="absolute left-0 top-1/4 bottom-1/4 w-1 bg-black rounded-r-full hidden md:block" />}
    </button>
  );
}

function StatItem({ label, value, icon }: { label: string, value: string, icon: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 bg-white/5 rounded-lg flex items-center justify-center">
          {icon}
        </div>
        <span className="text-xs font-bold text-white/60 uppercase tracking-widest">{label}</span>
      </div>
      <span className="text-lg font-black font-mono">{value}</span>
    </div>
  );
}

function LogCard({ log, onClick }: { log: any, onClick: () => void }) {
  return (
    <motion.div 
      whileHover={{ scale: 1.01, x: 5 }}
      onClick={onClick}
      className="bg-white/5 border border-white/10 rounded-2xl md:rounded-3xl p-4 md:p-6 cursor-pointer hover:bg-white/[0.07] transition-all group"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 md:gap-4">
          <div className="w-10 h-10 md:w-12 md:h-12 bg-black/40 border border-white/5 rounded-xl md:rounded-2xl flex items-center justify-center group-hover:border-cyan-500/30 transition-colors">
            <ClipboardList className="w-5 h-5 md:w-6 md:h-6 text-white/20 group-hover:text-cyan-400 transition-colors" />
          </div>
          <div>
            <div className="flex items-center gap-2 md:gap-3 mb-1">
              <h4 className="font-bold text-xs md:text-sm">{log.senderName}</h4>
              <SeverityBadge level={log.aiStructuredData.severity_level} />
            </div>
            <p className="text-[10px] md:text-xs text-white/40 line-clamp-1 max-w-[200px] md:max-w-md">{log.aiStructuredData.shift_summary}</p>
          </div>
        </div>
        <div className="flex items-center justify-between sm:justify-end gap-6">
          <div className="text-left sm:text-right">
            <p className="text-[8px] md:text-[10px] font-bold text-white/20 uppercase tracking-widest">Timestamp</p>
            <p className="text-[10px] md:text-xs font-mono text-white/60">{new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
          </div>
          <ChevronRight className="w-4 h-4 md:w-5 md:h-5 text-white/10 group-hover:text-cyan-400 transition-all" />
        </div>
      </div>
    </motion.div>
  );
}

function LogDetailModal({ log, onClose }: { log: any, onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/80 backdrop-blur-xl"
      />
      <motion.div 
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9, y: 20 }}
        className="w-full max-w-4xl bg-[#121212] border border-white/10 rounded-2xl md:rounded-[2.5rem] shadow-2xl overflow-hidden relative z-10 flex flex-col max-h-[90vh]"
      >
        <div className="px-6 md:px-8 py-4 md:py-6 border-b border-white/5 flex items-center justify-between bg-black/40">
          <div className="flex items-center gap-3 md:gap-4">
            <div className="w-10 h-10 md:w-12 md:h-12 bg-cyan-500 rounded-xl md:rounded-2xl flex items-center justify-center">
              <ClipboardList className="w-5 h-5 md:w-6 md:h-6 text-black" />
            </div>
            <div>
              <h3 className="text-base md:text-xl font-black uppercase tracking-tight italic">Shift Analysis Report</h3>
              <p className="text-[8px] md:text-[10px] text-white/40 font-bold uppercase tracking-widest truncate max-w-[150px] md:max-w-none">Log ID: {log._id} // {new Date(log.timestamp).toLocaleString()}</p>
            </div>
          </div>
          <SeverityBadge level={log.aiStructuredData.severity_level} />
        </div>

        <div className="flex-1 overflow-y-auto p-6 md:p-8 space-y-8 md:space-y-10">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-10">
            <section className="space-y-3 md:space-y-4">
              <label className="text-[10px] uppercase tracking-widest font-bold text-white/40 block ml-1">Original Transcript</label>
              <div className="p-4 md:p-6 bg-black/40 border border-white/5 rounded-2xl md:rounded-3xl text-xs md:text-sm leading-relaxed text-white/60 italic">
                "{log.rawTranscript}"
              </div>
            </section>

            <section className="space-y-3 md:space-y-4">
              <label className="text-[10px] uppercase tracking-widest font-bold text-white/40 block ml-1">AI Summary</label>
              <div className="p-4 md:p-6 bg-cyan-500/5 border border-cyan-500/20 rounded-2xl md:rounded-3xl text-xs md:text-sm font-bold text-cyan-400">
                {log.aiStructuredData.shift_summary}
              </div>
            </section>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-10">
            <section>
              <label className="text-[10px] uppercase tracking-widest font-bold text-white/40 block mb-3 md:mb-4 ml-1">Dispatch Audit</label>
              <div className="space-y-2">
                {log.notifiedPersonnel.map((p, i) => (
                  <div key={i} className="bg-emerald-500/5 border border-emerald-500/20 p-3 rounded-xl flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-emerald-500/20 rounded-lg flex items-center justify-center">
                        {p.deliveryChannel === 'Email' ? <Mail className="w-4 h-4 text-emerald-400" /> : <MessageSquare className="w-4 h-4 text-emerald-400" />}
                      </div>
                      <div>
                        <p className="text-xs font-bold text-white">{p.name}</p>
                        <p className="text-[10px] text-white/40 uppercase tracking-widest">{p.role}</p>
                      </div>
                    </div>
                    <span className="text-[8px] md:text-[10px] font-mono text-emerald-400 bg-emerald-400/10 px-2 py-0.5 rounded">DELIVERED</span>
                  </div>
                ))}
                {log.notifiedPersonnel.length === 0 && <p className="text-xs text-white/20 italic">No automated notifications triggered.</p>}
              </div>
            </section>

            <section>
              <label className="text-[10px] uppercase tracking-widest font-bold text-white/40 block mb-3 md:mb-4 ml-1">Smart Routing Tags</label>
              <div className="flex flex-wrap gap-2">
                {log.aiStructuredData.tags.map((tag, i) => (
                  <span key={i} className="px-2 py-1 bg-white/5 border border-white/10 rounded text-[10px] font-mono text-white/60">#{tag}</span>
                ))}
              </div>
            </section>
          </div>

          <div className="bg-cyan-500/5 border border-cyan-500/20 rounded-2xl md:rounded-[2rem] p-6 md:p-8">
            <h4 className="text-xs md:text-sm font-black uppercase tracking-widest text-cyan-400 mb-4 md:mb-6 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4" /> AI Structured Intelligence
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
              <div className="space-y-3">
                <label className="text-[10px] uppercase tracking-widest font-bold text-red-400">Critical Issues</label>
                <ul className="space-y-2">
                  {log.aiStructuredData.structured_log.issues.map((item, i) => (
                    <li key={i} className="text-xs text-white/80 flex gap-2">
                      <ChevronRight className="w-3 h-3 text-red-500 shrink-0 mt-0.5" /> {item}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="space-y-3">
                <label className="text-[10px] uppercase tracking-widest font-bold text-emerald-400">Actions Taken</label>
                <ul className="space-y-2">
                  {log.aiStructuredData.structured_log.actions.map((item, i) => (
                    <li key={i} className="text-xs text-white/80 flex gap-2">
                      <ChevronRight className="w-3 h-3 text-emerald-500 shrink-0 mt-0.5" /> {item}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="space-y-3">
                <label className="text-[10px] uppercase tracking-widest font-bold text-amber-400">Pending Tasks</label>
                <ul className="space-y-2">
                  {log.aiStructuredData.structured_log.pending.map((item, i) => (
                    <li key={i} className="text-xs text-white/80 flex gap-2">
                      <ChevronRight className="w-3 h-3 text-amber-500 shrink-0 mt-0.5" /> {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>

        <div className="px-8 py-6 bg-black/40 border-t border-white/5 flex justify-end">
          <button 
            onClick={onClose}
            className="px-6 py-2 bg-white text-black font-black rounded-lg hover:bg-cyan-400 transition-all uppercase text-xs tracking-widest"
          >
            Close Terminal
          </button>
        </div>
      </motion.div>
    </div>
  );
}

function ManagerChatbot({ logs }: { logs: ShiftLog[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'ai', text: string }>>([
    { role: 'ai', text: 'Hello Commander. I am VoxLog AI. Ask me anything about machines, personnel, or recent shift operations.' }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const userMsg = input.trim();
    setInput('');
    setMessages(prev => [...prev, { role: 'user', text: userMsg }]);
    setLoading(true);

    try {
      const response = await queryShiftLogs(logs, userMsg);
      setMessages(prev => [...prev, { role: 'ai', text: response }]);
    } catch (err) {
      setMessages(prev => [...prev, { role: 'ai', text: 'Sorry, I encountered an error processing your request.' }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed bottom-8 right-8 z-50">
      <AnimatePresence>
        {isOpen && (
          <motion.div 
            initial={{ opacity: 0, y: 20, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.9 }}
            className="w-[calc(100vw-2rem)] sm:w-[400px] h-[500px] bg-[#121212] border border-cyan-500/30 rounded-2xl shadow-2xl flex flex-col overflow-hidden mb-4"
          >
            <div className="bg-cyan-500/10 px-6 py-4 border-b border-cyan-500/20 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 bg-cyan-400 rounded-full animate-pulse" />
                <h3 className="text-xs font-black uppercase tracking-widest text-cyan-400">VoxLog Intelligence</h3>
              </div>
              <button onClick={() => setIsOpen(false)} className="text-white/40 hover:text-white">
                <Square className="w-4 h-4 rotate-45" />
              </button>
            </div>

            <div ref={scrollRef} className="flex-1 overflow-y-auto p-6 space-y-4">
              {messages.map((msg, i) => (
                <div key={i} className={cn(
                  "flex flex-col max-w-[85%]",
                  msg.role === 'user' ? "ml-auto items-end" : "items-start"
                )}>
                  <div className={cn(
                    "px-4 py-2.5 rounded-xl text-sm leading-relaxed",
                    msg.role === 'user' ? "bg-cyan-500 text-black font-medium" : "bg-white/5 text-white/80 border border-white/10"
                  )}>
                    {msg.text}
                  </div>
                </div>
              ))}
              {loading && (
                <div className="flex items-center gap-2 text-cyan-400/50 text-xs font-mono">
                  <Loader2 className="w-3 h-3 animate-spin" /> AI IS ANALYZING LOGS...
                </div>
              )}
            </div>

            <form onSubmit={handleSend} className="p-4 border-t border-white/5 bg-black/20">
              <div className="relative">
                <input 
                  type="text" 
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Query machines or personnel..."
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500/50 pr-12"
                />
                <button 
                  type="submit"
                  disabled={loading || !input.trim()}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-cyan-400 hover:text-cyan-300 disabled:opacity-30"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button 
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        onClick={() => setIsOpen(!isOpen)}
        className="w-16 h-16 bg-cyan-500 rounded-full flex items-center justify-center shadow-[0_0_30px_rgba(0,242,255,0.4)] relative group"
      >
        <MessageSquare className="w-8 h-8 text-black" />
        {!isOpen && (
          <div className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 rounded-full border-2 border-[#0a0a0a]" />
        )}
      </motion.button>
    </div>
  );
}

export default App;
