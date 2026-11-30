import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Search,
  Users,
} from 'lucide-react';
import {
  CHAT_LANGUAGES,
  CHAT_LANGUAGE_LIST,
  RELATIONSHIP_MODES,
  RELATIONSHIP_MODE_LIST,
  type DirectRoom,
  type RelationshipMode,
  type UserProfile,
} from '../types';
import {
  subscribeAllDirectRoomsForAdmin,
  subscribeAllUsersForAdmin,
} from '../lib/firebase';

interface AdminDashboardProps {
  ownerEmail: string;
  onBack: () => void;
}

function formatDateTime(ms?: number): string {
  if (!ms) return '—';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return '—';
  }
}

export function AdminDashboard({ ownerEmail, onBack }: AdminDashboardProps) {
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [rooms, setRooms] = useState<DirectRoom[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | RelationshipMode>('all');
  const [activeTab, setActiveTab] = useState<'members' | 'rooms'>('members');

  useEffect(() => {
    setLoadingMembers(true);
    setLoadingRooms(true);
    setErrorMsg(null);

    const unsubUsers = subscribeAllUsersForAdmin(
      (list) => {
        setMembers(list);
        setLoadingMembers(false);
      },
      (err) => {
        setErrorMsg(err.message);
        setLoadingMembers(false);
      },
    );

    const unsubRooms = subscribeAllDirectRoomsForAdmin(
      (list) => {
        setRooms(list);
        setLoadingRooms(false);
      },
      (err) => {
        setErrorMsg(err.message);
        setLoadingRooms(false);
      },
    );

    return () => {
      unsubUsers();
      unsubRooms();
    };
  }, []);

  const stats = useMemo(() => {
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const weekMs = 7 * dayMs;

    const totalMembers = members.length;
    const active24h = members.filter((m) => (m.updatedAtMs ?? 0) >= now - dayMs).length;
    const active7d = members.filter((m) => (m.updatedAtMs ?? 0) >= now - weekMs).length;
    const totalTurns = members.reduce((sum, m) => sum + (m.conversationTurns || 0), 0);
    const totalRooms = rooms.length;
    const connectedRooms = rooms.filter((r) => r.participantIds.length >= 2).length;

    const byMode: Record<RelationshipMode, number> = {
      stranger: 0,
      close_friend: 0,
      crush: 0,
      girlfriend: 0,
    };
    const byLanguage: Record<string, number> = {
      tenglish: 0,
      auto: 0,
      english: 0,
      hinglish: 0,
      tanglish: 0,
    };

    for (const m of members) {
      byMode[m.relationshipMode] = (byMode[m.relationshipMode] ?? 0) + 1;
      const lang = m.chatLanguage ?? 'auto';
      byLanguage[lang] = (byLanguage[lang] ?? 0) + 1;
    }

    return {
      totalMembers,
      active24h,
      active7d,
      totalTurns,
      totalRooms,
      connectedRooms,
      byMode,
      byLanguage,
    };
  }, [members, rooms]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return members.filter((m) => {
      if (modeFilter !== 'all' && m.relationshipMode !== modeFilter) return false;
      if (!q) return true;
      return (
        m.userName.toLowerCase().includes(q) ||
        m.companionName.toLowerCase().includes(q) ||
        (m.chatLanguage ?? 'auto').toLowerCase().includes(q) ||
        m.userId.toLowerCase().includes(q)
      );
    });
  }, [members, searchQuery, modeFilter]);

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rooms;
    return rooms.filter(
      (r) =>
        r.roomName.toLowerCase().includes(q) ||
        r.roomId.toLowerCase().includes(q) ||
        Object.values(r.participantNames).some((n) => n.toLowerCase().includes(q)),
    );
  }, [rooms, searchQuery]);

  const handleExportCsv = () => {
    const headers = [
      'Member Name',
      'Companion Name',
      'Companion Voice',
      'Relationship Mode',
      'Language',
      'Conversation Turns',
      'Joined At',
      'Last Active',
    ];
    const rows = members.map((m) => [
      `"${m.userName.replace(/"/g, '""')}"`,
      `"${m.companionName.replace(/"/g, '""')}"`,
      m.companionGender === 'male' ? 'Boy' : 'Girl',
      RELATIONSHIP_MODES[m.relationshipMode].shortLabel,
      CHAT_LANGUAGES[m.chatLanguage ?? 'auto'].shortLabel,
      String(m.conversationTurns ?? 0),
      `"${formatDateTime(m.createdAtMs)}"`,
      `"${formatDateTime(m.updatedAtMs)}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `moonlit-members-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="relative z-10 flex flex-col h-full w-full bg-[#0E0C12]/90">
      {/* Top Bar */}
      <header className="h-[64px] shrink-0 px-5 sm:px-7 flex items-center justify-between gap-4 border-b border-white/[0.07] bg-[#0E0C12]/80 backdrop-blur-xl">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] flex items-center justify-center text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer shrink-0"
            aria-label="Back to Moonlit"
          >
            <ArrowLeft className="w-[18px] h-[18px]" />
          </button>
          <div className="min-w-0">
            <h1 className="text-base font-semibold text-[#F5F3F7] truncate">
              Moonlit Member Dashboard
            </h1>
            <p className="text-xs text-[#9A94A6] truncate">
              Owner access · {ownerEmail}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={members.length === 0}
          className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] text-xs font-medium text-[#F5F3F7] disabled:opacity-40 inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV</span>
        </button>
      </header>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto chat-scroll p-5 sm:p-7 space-y-6">
        {errorMsg && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-400/25 px-4 py-3 text-xs text-rose-200">
            Unable to load some analytics records. Verify you are signed in with your verified owner
            account ({ownerEmail}).
          </div>
        )}

        {/* 4-Column KPI Strip */}
        <section aria-label="Member metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-2xl bg-white/[0.035] border border-white/[0.07] p-4 space-y-1">
            <p className="text-xs text-[#9A94A6]">Total Members</p>
            <p className="text-2xl font-semibold text-[#F5F3F7] tabular-nums">
              {loadingMembers ? '—' : stats.totalMembers.toLocaleString()}
            </p>
            <p className="text-[11px] text-[#9A94A6]">Registered accounts</p>
          </div>

          <div className="rounded-2xl bg-white/[0.035] border border-white/[0.07] p-4 space-y-1">
            <p className="text-xs text-[#9A94A6]">Active Last 24h</p>
            <p className="text-2xl font-semibold text-[#F5F3F7] tabular-nums">
              {loadingMembers ? '—' : stats.active24h.toLocaleString()}
            </p>
            <p className="text-[11px] text-[#9A94A6] tabular-nums">
              {stats.active7d.toLocaleString()} active in 7 days
            </p>
          </div>

          <div className="rounded-2xl bg-white/[0.035] border border-white/[0.07] p-4 space-y-1">
            <p className="text-xs text-[#9A94A6]">Total AI Exchanges</p>
            <p className="text-2xl font-semibold text-[#F5F3F7] tabular-nums">
              {loadingMembers ? '—' : stats.totalTurns.toLocaleString()}
            </p>
            <p className="text-[11px] text-[#9A94A6]">Across all members</p>
          </div>

          <div className="rounded-2xl bg-white/[0.035] border border-white/[0.07] p-4 space-y-1">
            <p className="text-xs text-[#9A94A6]">Direct Chat Rooms</p>
            <p className="text-2xl font-semibold text-[#F5F3F7] tabular-nums">
              {loadingRooms ? '—' : stats.totalRooms.toLocaleString()}
            </p>
            <p className="text-[11px] text-[#9A94A6] tabular-nums">
              {stats.connectedRooms.toLocaleString()} active two-way rooms
            </p>
          </div>
        </section>

        {/* Distribution Breakdown (2 Columns) */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-5 space-y-3.5">
            <h2 className="text-sm font-semibold text-[#F5F3F7]">Relationship Mode Distribution</h2>
            <div className="space-y-2.5">
              {RELATIONSHIP_MODE_LIST.map((mode) => {
                const count = stats.byMode[mode.id] ?? 0;
                const pct = stats.totalMembers > 0 ? Math.round((count / stats.totalMembers) * 100) : 0;
                return (
                  <div key={mode.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#F5F3F7]/90">{mode.shortLabel}</span>
                      <span className="text-[#9A94A6] tabular-nums">
                        {count} · {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${pct}%`, backgroundColor: mode.accentHex }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-5 space-y-3.5">
            <h2 className="text-sm font-semibold text-[#F5F3F7]">Preferred Chat Languages</h2>
            <div className="space-y-2.5">
              {CHAT_LANGUAGE_LIST.map((lang) => {
                const count = stats.byLanguage[lang.id] ?? 0;
                const pct = stats.totalMembers > 0 ? Math.round((count / stats.totalMembers) * 100) : 0;
                return (
                  <div key={lang.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#F5F3F7]/90">{lang.shortLabel}</span>
                      <span className="text-[#9A94A6] tabular-nums">
                        {count} · {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#C06C84] transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Directory Controls & Data Table */}
        <section className="rounded-2xl bg-white/[0.03] border border-white/[0.07] overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Segmented Tab Switch */}
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.06] self-start">
              <button
                type="button"
                onClick={() => setActiveTab('members')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'members'
                    ? 'bg-white/[0.12] text-[#F5F3F7]'
                    : 'text-[#9A94A6] hover:text-[#F5F3F7]'
                }`}
              >
                Members ({members.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('rooms')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'rooms'
                    ? 'bg-white/[0.12] text-[#F5F3F7]'
                    : 'text-[#9A94A6] hover:text-[#F5F3F7]'
                }`}
              >
                Direct Rooms ({rooms.length})
              </button>
            </div>

            {/* Search & Mode Filter */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-[220px]">
                <Search className="w-3.5 h-3.5 text-[#9A94A6] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={activeTab === 'members' ? 'Search members...' : 'Search rooms...'}
                  className="w-full min-h-[38px] pl-8 pr-3 rounded-xl bg-black/30 border border-white/[0.08] text-xs text-[#F5F3F7] placeholder:text-[#9A94A6]/65 focus:outline-none focus:border-white/25"
                />
              </div>

              {activeTab === 'members' && (
                <select
                  value={modeFilter}
                  onChange={(e) => setModeFilter(e.target.value as 'all' | RelationshipMode)}
                  className="min-h-[38px] px-3 rounded-xl bg-[#191522] border border-white/[0.08] text-xs text-[#F5F3F7] focus:outline-none"
                  aria-label="Filter by relationship mode"
                >
                  <option value="all">All modes</option>
                  {RELATIONSHIP_MODE_LIST.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.shortLabel}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {activeTab === 'members' ? (
            loadingMembers ? (
              <div className="p-6 space-y-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-10 rounded-lg bg-white/[0.04] animate-pulse" />
                ))}
              </div>
            ) : filteredMembers.length === 0 ? (
              <div className="py-12 px-6 text-center space-y-2">
                <Users className="w-6 h-6 text-[#9A94A6] mx-auto" />
                <p className="text-sm font-medium text-[#F5F3F7]">No members found</p>
                <p className="text-xs text-[#9A94A6]">
                  {members.length === 0
                    ? 'New accounts will appear here live as soon as users sign in.'
                    : 'Try clearing your search or mode filter.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.06] text-[11px] font-medium text-[#9A94A6]">
                      <th className="py-3 px-4">Member</th>
                      <th className="py-3 px-4">Companion</th>
                      <th className="py-3 px-4">Mode</th>
                      <th className="py-3 px-4">Language</th>
                      <th className="py-3 px-4 text-right">Turns</th>
                      <th className="py-3 px-4 text-right">Last Active</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] text-xs">
                    {filteredMembers.map((member) => (
                      <tr
                        key={member.userId}
                        className="hover:bg-white/[0.03] transition-colors"
                      >
                        <td className="py-3 px-4">
                          <p className="font-medium text-[#F5F3F7]">{member.userName}</p>
                          <p className="text-[11px] text-[#9A94A6] font-mono">
                            {member.userId.slice(0, 10)}...
                          </p>
                        </td>
                        <td className="py-3 px-4 text-[#F5F3F7]/85">
                          {member.companionName} ·{' '}
                          <span className="text-[#9A94A6]">
                            {member.companionGender === 'male' ? 'Boy' : 'Girl'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-[#F5F3F7]/85">
                          {RELATIONSHIP_MODES[member.relationshipMode].shortLabel}
                        </td>
                        <td className="py-3 px-4 text-[#9A94A6]">
                          {CHAT_LANGUAGES[member.chatLanguage ?? 'auto'].shortLabel}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#F5F3F7]">
                          {member.conversationTurns ?? 0}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums text-[#9A94A6] whitespace-nowrap">
                          {formatDateTime(member.updatedAtMs)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : loadingRooms ? (
            <div className="p-6 space-y-3">
              {[0, 1].map((i) => (
                <div key={i} className="h-10 rounded-lg bg-white/[0.04] animate-pulse" />
              ))}
            </div>
          ) : filteredRooms.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-2">
              <p className="text-sm font-medium text-[#F5F3F7]">No direct chat rooms yet</p>
              <p className="text-xs text-[#9A94A6]">
                Rooms created by users in Direct Messages appear here in real time.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.06] text-[11px] font-medium text-[#9A94A6]">
                    <th className="py-3 px-4">Room</th>
                    <th className="py-3 px-4">Invite Code</th>
                    <th className="py-3 px-4">Participants</th>
                    <th className="py-3 px-4">Access</th>
                    <th className="py-3 px-4 text-right">Last Activity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] text-xs">
                  {filteredRooms.map((room) => (
                    <tr key={room.roomId} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-3 px-4 font-medium text-[#F5F3F7]">{room.roomName}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#9A94A6]">
                        {room.roomId}
                      </td>
                      <td className="py-3 px-4 text-[#F5F3F7]/85">
                        {room.participantIds.length} ·{' '}
                        <span className="text-[#9A94A6]">
                          {Object.values(room.participantNames).join(', ')}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[#9A94A6]">
                        {room.isJoinable ? 'Open' : 'Locked'}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-[#9A94A6] whitespace-nowrap">
                        {formatDateTime(room.lastMessageAtMs || room.updatedAtMs)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
