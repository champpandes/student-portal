(function (App) {
  'use strict';

  const state = App.state;

  let sortDirNo = 1;
  let sortDirName = 1;

  // Helper for blank remarks if quarters are missing
  function getDisplayRemarks(s) {
    const hasQ = (val) => val !== undefined && val !== null && val !== '' && val !== '-';
    const missingCount = [!hasQ(s.q1), !hasQ(s.q2), !hasQ(s.q3), !hasQ(s.q4)].filter(Boolean).length;
    if (missingCount > 0) return '';
    return s.remarks || '';
  }

  // ---------- Sidebar ----------
  App.toggleSidebar = function () {
    const sidebar = document.getElementById('admin-sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    if (window.innerWidth < 768) {
      const open = sidebar.classList.toggle('mobile-open');
      if (backdrop) {
        if (open) {
          backdrop.classList.remove('hidden', 'pointer-events-none');
          setTimeout(() => backdrop.classList.remove('opacity-0'), 10);
        } else {
          backdrop.classList.add('opacity-0', 'pointer-events-none');
          setTimeout(() => backdrop.classList.add('hidden'), 300);
        }
      }
    } else {
      sidebar.classList.toggle('collapsed');
    }
  };

  App.closeMobileSidebar = function () {
    if (window.innerWidth < 768) {
      const sidebar = document.getElementById('admin-sidebar');
      const backdrop = document.getElementById('sidebar-backdrop');
      if (sidebar) sidebar.classList.remove('mobile-open');
      if (backdrop) {
        backdrop.classList.add('opacity-0', 'pointer-events-none');
        setTimeout(() => backdrop.classList.add('hidden'), 300);
      }
    }
  };

  // ---------- Tabs ----------
  App.switchAdminTab = function (tabName, btnElement) {
    document.querySelectorAll('.admin-tab-content').forEach(t => t.classList.add('hidden-screen'));
    document.querySelectorAll('.admin-tab-btn').forEach(btn => {
      const base = "admin-tab-btn w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold transition-all hover:bg-slate-800 text-slate-400 hover:text-white";
      const shouldHide = btn.classList.contains('hidden-screen');
      btn.className = base + (shouldHide ? ' hidden-screen' : '');
    });

    const active = document.getElementById('tab-' + tabName);
    if (active) active.classList.remove('hidden-screen');
    if (btnElement) {
      btnElement.className = "admin-tab-btn w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold transition-all bg-indigo-600 text-white shadow-md shadow-indigo-600/20";
    }
    App.closeMobileSidebar();

    if (tabName === 'roster') {
      App.loadRoster();
    }
    if (tabName === 'grades') {
      App.loadAdminDashboard();
    }

    if (tabName === 'grading-sheet') {
      const sections = [];
      const seen = {};
      state.currentAdminData.forEach(s => {
        if (s.section && !seen[s.section]) { seen[s.section] = true; sections.push(s.section); }
      });
      sections.sort();
      const gsSec = document.getElementById('gs-section');
      if (gsSec) {
        const current = gsSec.value;
        const list = sections.length ? sections : ["Section A", "Section B", "Block 1", "Block 2"];
        gsSec.innerHTML = '<option value="All">All Sections</option>' +
          list.map(s => '<option value="' + App.esc(s) + '">' + App.esc(s) + '</option>').join('');
        if (current) gsSec.value = current;
      }
      App.updateGradingSheetPreview();
    }

    if (tabName === 'analytics') {
      if (App.refreshAnalytics) App.refreshAnalytics();
    }

    if (tabName === 'registrations') {
      if (App.loadPendingRegistrations) App.loadPendingRegistrations();
    }

    if (tabName === 'sections') {
      App.invalidateSectionsCache();
      if (App.fetchAllSectionsForDropdowns) {
        App.fetchAllSectionsForDropdowns().then(() => {
          if (App.renderSectionsList) App.renderSectionsList();
        });
      } else if (App.renderSectionsList) {
        App.renderSectionsList();
      }
    }

    if (tabName === 'profile') {
      if (App.loadProfileTab) App.loadProfileTab();
    }

    if (tabName === 'teachers') {
      if (!state.currentTeacher || state.currentTeacher.role !== 'super_admin') {
        App.showToast('Super admin access required.', 'error');
        App.switchAdminTab('grades', document.querySelector('[data-tab="grades"]'));
        return;
      }
      if (App.renderTeacherManagementTab) App.renderTeacherManagementTab();
    }
  };

  // ---------- Refresh ----------
  App.refreshDashboard = async function () {
    const btn = document.getElementById('refresh-dashboard-btn');

    await App.withButtonLoading(btn, async () => {
      App.invalidateAllCache();
      state.allAdminGradesCache = {};

      try {
        await App.loadAdminDashboard();
        if (App.loadRoster) await App.loadRoster();
        if (App.loadPendingRegistrations) App.loadPendingRegistrations();
        App.showToast("Dashboard refreshed.");
      } catch (e) {
        console.error(e);
        App.showToast("Refresh failed. Try again.", "error");
      }
    }, { text: 'Refreshing...' });
  };

  // ---------- Timestamp ----------
  App.updateLastSavedTimestamp = function () {
    const badge = document.getElementById('last-saved-badge');
    const text = document.getElementById('last-saved-text');
    if (!badge || !text) return;
    text.textContent = new Date().toLocaleTimeString([], {
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
    badge.classList.remove('hidden');
    badge.classList.add('flex');
  };

  // ---------- Roster (Student Pool) ----------
  App.loadRoster = async function () {
    const tbody = document.getElementById('roster-table-body');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td class="p-8 text-center text-slate-400 animate-pulse" colspan="6">Loading roster...</td></tr>';

    const res = await App.apiCall({ action: "getAllGrades", subject: "All" });
    
    if (!Array.isArray(res)) {
      tbody.innerHTML = '<tr><td class="p-8 text-center text-rose-500 font-bold" colspan="6">Failed to load roster.</td></tr>';
      return;
    }

    const uniqueStudents = {};
    res.forEach(r => {
      if (!uniqueStudents[r.studentNumber]) {
        uniqueStudents[r.studentNumber] = {
          studentNumber: r.studentNumber,
          name: r.name,
          section: r.section,
          subjects: []
        };
      }
      if (r.subject && r.subject !== "No subjects enrolled") {
        uniqueStudents[r.studentNumber].subjects.push(r.subject);
      }
    });

    const list = Object.values(uniqueStudents);
    list.sort((a, b) => a.name.localeCompare(b.name));

    const sections = [...new Set(list.map(s => s.section))].sort();
    const secFilter = document.getElementById('roster-section-filter');
    if (secFilter) {
      const curr = secFilter.value;
      secFilter.innerHTML = '<option value="All">All Sections</option>' + sections.map(s => `<option value="${App.esc(s)}">${App.esc(s)}</option>`).join('');
      if (sections.includes(curr)) secFilter.value = curr;
    }

    const bulkSubj = document.getElementById('bulk-subject-select');
    if (bulkSubj) {
      bulkSubj.innerHTML = '<option value="">Select subject to enroll...</option>' + state.availableSubjects.map(s => `<option value="${App.esc(s)}">${App.esc(s)}</option>`).join('');
    }

    if (list.length === 0) {
      tbody.innerHTML = '<tr><td class="p-8 text-center text-slate-400 font-bold" colspan="6">No students in the pool yet.</td></tr>';
      return;
    }

    tbody.innerHTML = list.map(s => {
      const subjectText = s.subjects.length === 0 
        ? '<span class="text-slate-400 italic text-xs">None assigned</span>'
        : s.subjects.map(sub => `<span class="inline-block bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-md text-[10px] font-bold mr-1 mb-1 border border-indigo-100">${App.esc(sub)}</span>`).join('');

      return `<tr class="hover:bg-indigo-50/30 transition-colors roster-row" data-section="${App.esc(s.section)}">
        <td class="p-4"><input type="checkbox" class="roster-checkbox w-4 h-4 accent-indigo-600 rounded" value="${App.esc(s.studentNumber)}"></td>
        <td class="p-4 font-semibold text-slate-600">${App.esc(s.studentNumber)}</td>
        <td class="p-4 font-bold text-slate-800">${App.esc(s.name)}</td>
        <td class="p-4 text-slate-500 font-medium">${App.esc(s.section)}</td>
        <td class="p-4">${subjectText}</td>
        <td class="p-4 text-center">
          <button type="button" data-action="manage-roster" data-id="${App.esc(s.studentNumber)}" class="text-indigo-600 bg-indigo-50 px-4 py-1.5 rounded-lg text-xs font-bold hover:bg-indigo-600 hover:text-white transition-colors border border-indigo-100">Manage</button>
        </td>
      </tr>`;
    }).join('');

    App.filterRoster();
    App.updateBulkActionBar();
  };

  App.filterRoster = function () {
    const search = (document.getElementById('roster-search').value || '').toLowerCase().trim();
    const sec = document.getElementById('roster-section-filter').value;
    
    document.querySelectorAll('#roster-table-body tr.roster-row').forEach(row => {
      const text = row.textContent.toLowerCase();
      const rowSec = row.dataset.section;
      const matchSearch = text.includes(search);
      const matchSec = sec === 'All' || rowSec === sec;
      
      if (matchSearch && matchSec) row.classList.remove('hidden');
      else row.classList.add('hidden');
    });

    document.getElementById('roster-select-all').checked = false;
    document.querySelectorAll('.roster-checkbox').forEach(cb => cb.checked = false);
    App.updateBulkActionBar();
  };

  App.updateBulkActionBar = function () {
    const checked = document.querySelectorAll('.roster-checkbox:checked');
    const bar = document.getElementById('bulk-action-bar');
    const count = document.getElementById('selected-count');
    
    if (checked.length > 0) {
      bar.classList.remove('hidden');
      count.textContent = checked.length;
    } else {
      bar.classList.add('hidden');
    }
  };

  App.executeBulkEnroll = async function () {
    const btn = document.getElementById('bulk-enroll-btn');
    const subject = document.getElementById('bulk-subject-select').value;
    const checked = document.querySelectorAll('.roster-checkbox:checked');
    const studentNumbers = Array.from(checked).map(cb => cb.value);

    if (!subject) { App.showToast('Please select a subject.', 'error'); return; }
    if (studentNumbers.length === 0) return;

    await App.withButtonLoading(btn, async () => {
      const res = await App.apiCall({
        action: "bulkEnrollStudents",
        studentNumbers: studentNumbers,
        subjectName: subject
      }, { retries: 1 });

      if (res.success) {
        App.showToast(res.message || `Successfully enrolled ${res.processed} students.`);
        App.loadRoster();
      } else {
        App.showToast(res.message || 'Failed to enroll.', 'error');
      }
    }, { text: 'Enrolling...' });
  };

  App.openTeacherPendingRequests = async function () {
    const modal = document.getElementById('pending-requests-modal');
    const list = document.getElementById('teacher-pending-list');
    
    list.innerHTML = '<div class="text-center text-slate-400 py-6 text-sm animate-pulse">Loading requests...</div>';
    App.openModal(modal);

    try {
      const res = await App.apiCall({ action: 'getPendingRegistrations' });
      if (!res.success) throw new Error(res.message || 'Failed to fetch.');

      if (!res.pending || res.pending.length === 0) {
        list.innerHTML = '<div class="text-center text-emerald-600 font-bold py-8 text-sm">🎉 No pending requests! All your students are approved.</div>';
        return;
      }

      list.innerHTML = res.pending.map(item => 
        '<div class="bg-amber-50 border border-amber-200 rounded-xl p-3 flex justify-between items-center">' +
          '<div>' +
            '<div class="font-bold text-sm text-slate-800">' + App.esc(item.name) + '</div>' +
            '<div class="text-xs text-slate-500 font-semibold">' + App.esc(item.studentNumber) + ' &bull; ' + App.esc(item.section || 'No Section') + '</div>' +
          '</div>' +
          '<span class="text-[10px] font-black uppercase text-amber-600 bg-amber-100 px-2 py-1 rounded">Pending</span>' +
        '</div>'
      ).join('');

    } catch (e) {
      list.innerHTML = '<div class="text-center text-rose-500 py-6 text-sm">Error: ' + e.message + '</div>';
    }
  };

  App.closeTeacherPendingRequests = function () {
    App.closeModal(document.getElementById('pending-requests-modal'));
  };

  // ---------- Dashboard (Grade Book) ----------
  App.loadAdminDashboard = async function () {
    const tbody = document.getElementById('admin-table-body');
    const mobileList = document.getElementById('admin-mobile-card-list');
    const sync = document.getElementById('sync-indicator');

    if (state.availableSubjects.length === 0) {
      try {
        await App.fetchSubjects();
      } catch (e) {
        console.warn('fetchSubjects failed inside loadAdminDashboard', e);
      }
    }

    if (state.availableSubjects.length === 0) {
      tbody.innerHTML = '<tr><td class="p-8 text-center text-slate-400 font-bold" colspan="9">Please add a subject to start managing students.</td></tr>';
      mobileList.innerHTML = '<div class="p-8 text-center text-slate-400 font-bold bg-white rounded-2xl border border-slate-100">Please add a subject to start managing students.</div>';
      return;
    }

    const key = App.cacheKey(state.activeAdminSubject);
    const cached = sessionStorage.getItem(key);
    const myReq = ++state.reqSeq;

    if (cached) {
      try {
        state.currentAdminData = JSON.parse(cached);
        App.populateSectionFilter();
        App.applyAdminFilters();
        if (sync) { sync.classList.remove('hidden'); sync.classList.add('flex'); }
      } catch (e) { console.warn("Cache read error", e); }
    } else {
      const skeleton = '<tr class="animate-pulse border-b border-slate-100">' +
        '<td class="p-4"><div class="h-4 bg-slate-200 rounded w-20"></div></td>' +
        '<td class="p-4"><div class="h-4 bg-slate-200 rounded w-32 mb-1"></div><div class="h-3 bg-slate-100 rounded w-24"></div></td>' +
        '<td class="p-4"><div class="h-4 bg-slate-200 rounded w-8 mx-auto"></div></td>' +
        '<td class="p-4"><div class="h-4 bg-slate-200 rounded w-8 mx-auto"></div></td>' +
        '<td class="p-4"><div class="h-4 bg-slate-200 rounded w-8 mx-auto"></div></td>' +
        '<td class="p-4"><div class="h-4 bg-slate-200 rounded w-8 mx-auto"></div></td>' +
        '<td class="p-4"><div class="h-5 bg-slate-300 rounded w-10 mx-auto"></div></td>' +
        '<td class="p-4"><div class="h-5 bg-slate-200 rounded-full w-16 mx-auto"></div></td>' +
        '<td class="p-4"><div class="h-8 bg-slate-200 rounded-lg w-20 mx-auto"></div></td>' +
      '</tr>';
      tbody.innerHTML = skeleton.repeat(6);
      mobileList.innerHTML = '<div class="p-8 text-center text-slate-400 font-bold bg-white rounded-2xl animate-pulse">Loading students...</div>';
    }

    try {
      const res = await App.apiCall({
        action: "getAllGrades",
        pin: state.adminPin,
        subject: state.activeAdminSubject
      }, { retries: 1, timeout: 30000 });

      if (myReq !== state.reqSeq) return;

      if (Array.isArray(res)) {
        sessionStorage.setItem(key, JSON.stringify(res));
        state.currentAdminData = res;
        App.populateSectionFilter();
        App.applyAdminFilters();
        App.updateLastSavedTimestamp();

        const sections = [];
        const seen = {};
        res.forEach(s => {
          if (s.section && !seen[s.section]) { seen[s.section] = true; sections.push(s.section); }
        });
        sections.sort();
        state.sectionsCache = sections;
        App.populateSectionDropdownsUI(sections);

        const gsSec = document.getElementById('gs-section');
        if (gsSec) {
          const current = gsSec.value;
          gsSec.innerHTML = '<option value="All">All Sections</option>' +
            sections.map(s => '<option value="' + App.esc(s) + '">' + App.esc(s) + '</option>').join('');
          if (current) gsSec.value = current;
        }

        if (App.populateAnalyticsFilters) {
          App.populateAnalyticsFilters(state.availableSubjects, sections);
        }
      } else if (!cached) {
        const msg = App.esc(res && res.message || 'Could not load data.');
        tbody.innerHTML = '<tr><td class="p-8 text-center text-rose-500 font-bold" colspan="9">' + msg + '</td></tr>';
        mobileList.innerHTML = '<div class="p-8 text-center text-rose-500 font-bold bg-white rounded-2xl">' + msg + '</div>';
      } else {
        App.showToast("Offline: showing cached data.", "error");
      }
    } catch (error) {
      if (!cached) {
        tbody.innerHTML = '<tr><td class="p-8 text-center text-rose-500 font-bold" colspan="9">Network error.</td></tr>';
        mobileList.innerHTML = '<div class="p-8 text-center text-rose-500 font-bold bg-white rounded-2xl">Network error.</div>';
        App.showToast("Network error loading dashboard.", "error");
      } else {
        App.showToast("Offline: showing cached data.", "error");
      }
    } finally {
      if (sync && myReq === state.reqSeq) { sync.classList.add('hidden'); sync.classList.remove('flex'); }
    }
  };

  // ---------- Quarter filter ----------
  App.filterByQuarter = function (q) {
    state.activeQuarterFilter = q;
    document.querySelectorAll('.quarter-pill').forEach(btn => {
      btn.className = "quarter-pill px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-slate-600 border border-slate-200 shadow-sm transition-all hover:bg-slate-50";
    });
    const active = document.getElementById('q-pill-' + q);
    if (active) {
      active.className = "quarter-pill px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 text-white shadow-sm transition-all";
    }

    ['1st','2nd','3rd','4th'].forEach(qtr => {
      document.querySelectorAll('.col-q-' + qtr).forEach(el => {
        if (q === 'All' || q === qtr) el.classList.remove('hidden');
        else el.classList.add('hidden');
      });
    });
    App.applyAdminFilters();
  };

  // ---------- Table render ----------
  App.renderAdminTable = function (data) {
    const tbody = document.getElementById('admin-table-body');
    if (data.length === 0) {
      tbody.innerHTML = '<tr><td class="p-8 text-center text-slate-400 font-bold" colspan="9">No students found for this subject.</td></tr>';
      return;
    }

    const qCell = (student, quarter, val) => {
      const hidden = (state.activeQuarterFilter !== 'All' && state.activeQuarterFilter !== quarter) ? 'hidden' : '';
      
      let colorClass = 'text-indigo-600'; // default blue
      if (val !== '' && val !== null && val !== undefined && val !== '-') {
        const num = Number(val);
        if (!isNaN(num)) {
          if (num < 75) {
            colorClass = 'text-rose-600';
          } else if (num >= 75 && num <= 80) {
            colorClass = 'text-yellow-500';
          } else {
            colorClass = 'text-emerald-600';
          }
        }
      }

      return '<td class="p-4 text-center col-q col-q-' + quarter + ' ' + hidden + '">' +
        '<button type="button" data-quarter="' + quarter + '" class="' + colorClass + ' font-bold hover:underline focus:outline-none focus:ring-2 focus:ring-indigo-400 rounded px-1" aria-label="View ' + quarter + ' quarter breakdown">' +
          (App.esc(val) || '-') +
        '</button></td>';
    };

    tbody.innerHTML = data.map(student =>
      '<tr class="hover:bg-indigo-50/30 transition-colors group" data-id="' + App.esc(student.studentNumber) + '" data-subject="' + App.esc(student.subject) + '">' +
        '<td class="p-4 font-semibold text-slate-600">' + App.esc(student.studentNumber) + '</td>' +
        '<td class="p-4">' +
          '<div class="font-bold text-slate-800">' + App.esc(student.name) + '</div>' +
          '<div class="text-[11px] font-bold text-slate-400 mt-0.5">' + App.esc(student.section) + ' &bull; <span class="text-indigo-500">' + App.esc(student.subject) + '</span></div>' +
        '</td>' +
        qCell(student, '1st', student.q1) +
        qCell(student, '2nd', student.q2) +
        qCell(student, '3rd', student.q3) +
        qCell(student, '4th', student.q4) +
        '<td class="p-4 text-center font-black">' + (App.esc(student.final) || '-') + '</td>' +
        '<td class="p-4">' + App.remarksBadge(getDisplayRemarks(student)) + '</td>' +
        '<td class="p-4 text-center">' +
          '<button type="button" data-action="manage" class="text-indigo-600 bg-indigo-50 px-4 py-1.5 rounded-lg text-xs font-bold hover:bg-indigo-600 hover:text-white transition-colors border border-indigo-100">Manage</button>' +
        '</td>' +
      '</tr>'
    ).join('');
  };

  App.renderAdminMobileCards = function (data) {
    const list = document.getElementById('admin-mobile-card-list');
    if (data.length === 0) {
      list.innerHTML = '<div class="p-6 text-center text-slate-400 font-bold bg-white rounded-2xl border border-slate-100">No students found.</div>';
      return;
    }

    list.innerHTML = data.map((student, index) => {
      const qBox = (quarter, label, val) => {
        const hidden = (state.activeQuarterFilter !== 'All' && state.activeQuarterFilter !== quarter) ? 'hidden' : '';
        
        let colorClass = 'text-slate-700'; // default
        if (val !== '' && val !== null && val !== undefined && val !== '-') {
          const num = Number(val);
          if (!isNaN(num)) {
            if (num < 75) {
              colorClass = 'text-rose-600';
            } else if (num >= 75 && num <= 80) {
              colorClass = 'text-yellow-500';
            } else {
              colorClass = 'text-emerald-600';
            }
          }
        }

        return '<button type="button" data-quarter="' + quarter + '" class="bg-slate-50 p-2.5 rounded-xl border border-slate-100 ' + hidden + ' hover:bg-indigo-50 transition-colors text-left w-full" aria-label="View ' + quarter + ' breakdown">' +
          '<div class="text-[10px] font-bold text-slate-400 uppercase">' + label + '</div>' +
          '<div class="text-sm font-black ' + colorClass + ' mt-0.5">' + (App.esc(val) || '-') + '</div>' +
        '</button>';
      };

      return '<div class="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 transition-all" data-id="' + App.esc(student.studentNumber) + '" data-subject="' + App.esc(student.subject) + '" data-idx="' + index + '">' +
        '<div class="flex items-center justify-between cursor-pointer select-none" data-action="toggle">' +
          '<div class="overflow-hidden pr-2">' +
            '<div class="text-xs font-bold text-slate-400">ID: ' + App.esc(student.studentNumber) + '</div>' +
            '<div class="text-base font-bold text-slate-800 truncate">' + App.esc(student.name) + '</div>' +
            '<div class="text-[11px] font-semibold text-indigo-500 mt-0.5">' + App.esc(student.section) + ' &bull; ' + App.esc(student.subject) + '</div>' +
          '</div>' +
          '<div class="flex items-center gap-3 shrink-0">' +
            '<div class="text-right">' +
              '<div class="text-[10px] uppercase font-bold text-slate-400">Final</div>' +
              '<div class="text-lg font-black text-indigo-600">' + (App.esc(student.final) || '-') + '</div>' +
            '</div>' +
            '<div id="mobile-arrow-' + index + '" class="w-8 h-8 rounded-full bg-slate-50 flex items-center justify-center text-slate-400 transition-transform duration-200">' +
              '<svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div id="mobile-drawer-' + index + '" class="hidden pt-4 mt-4 border-t border-slate-100">' +
          '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">' +
            qBox('1st', '1st Qtr', student.q1) +
            qBox('2nd', '2nd Qtr', student.q2) +
            qBox('3rd', '3rd Qtr', student.q3) +
            qBox('4th', '4th Qtr', student.q4) +
          '</div>' +
          '<div class="flex items-center justify-between pt-2">' +
            '<div>' + App.remarksBadge(getDisplayRemarks(student)) + '</div>' +
            '<button type="button" data-action="manage" class="text-indigo-600 bg-indigo-50 px-4 py-2 rounded-xl text-xs font-bold hover:bg-indigo-600 hover:text-white transition-colors border border-indigo-100 shadow-sm">Manage Grades</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  };

  App.toggleMobileCard = function (index) {
    const drawer = document.getElementById('mobile-drawer-' + index);
    const arrow = document.getElementById('mobile-arrow-' + index);
    if (!drawer) return;
    if (drawer.classList.contains('hidden')) {
      drawer.classList.remove('hidden');
      arrow.style.transform = 'rotate(180deg)';
      arrow.classList.add('bg-indigo-50', 'text-indigo-600');
    } else {
      drawer.classList.add('hidden');
      arrow.style.transform = 'rotate(0deg)';
      arrow.classList.remove('bg-indigo-50', 'text-indigo-600');
    }
  };

  // ---------- Filters ----------
  App.applyAdminFilters = function () {
    const search = (document.getElementById('admin-search')?.value || '').toLowerCase().trim();
    const sec = document.getElementById('section-filter').value;
    const sort = document.getElementById('admin-sort')?.value || 'name-asc';

    let filtered = state.currentAdminData.filter(s =>
      (s.name.toLowerCase().indexOf(search) !== -1 || String(s.studentNumber).indexOf(search) !== -1) &&
      (sec === "All" || s.section === sec)
    );

    filtered.sort((a, b) => {
       if (sort === 'name-asc') return a.name.localeCompare(b.name);
       if (sort === 'name-desc') return b.name.localeCompare(a.name);
       if (sort === 'no-asc') return String(a.studentNumber).localeCompare(String(b.studentNumber));
       if (sort === 'no-desc') return String(b.studentNumber).localeCompare(String(a.studentNumber));
       if (sort === 'grade-desc') {
         const aF = Number(a.final) || 0;
         const bF = Number(b.final) || 0;
         return bF - aF;
       }
       return 0;
    });

    App.renderAdminTable(filtered);
    App.renderAdminMobileCards(filtered);
  };

  App.populateSectionFilter = function () {
    const sections = [];
    const seen = {};
    state.currentAdminData.forEach(s => {
      if (s.section && !seen[s.section]) { seen[s.section] = true; sections.push(s.section); }
    });
    sections.sort();
    const el = document.getElementById('section-filter');
    if (el) {
      el.innerHTML = '<option value="All">All Sections</option>' +
        sections.map(s => '<option value="' + App.esc(s) + '">' + App.esc(s) + '</option>').join('');
    }
  };

  // ---------- Sorting ----------
  App.sortByStudentNo = function () {
    sortDirNo *= -1;
    state.currentAdminData.sort((a, b) => {
      const x = String(a.studentNumber).toLowerCase();
      const y = String(b.studentNumber).toLowerCase();
      return x < y ? -1 * sortDirNo : (x > y ? 1 * sortDirNo : 0);
    });
    document.getElementById('student-no-sort-icon').innerHTML = sortDirNo === 1 ? '&#8593;' : '&#8595;';
    document.getElementById('name-sort-icon').innerHTML = '&#8597;';
    App.applyAdminFilters();
  };

  App.sortByName = function () {
    sortDirName *= -1;
    state.currentAdminData.sort((a, b) => {
      const x = String(a.name).toLowerCase();
      const y = String(b.name).toLowerCase();
      return x < y ? -1 * sortDirName : (x > y ? 1 * sortDirName : 0);
    });
    document.getElementById('name-sort-icon').innerHTML = sortDirName === 1 ? '&#8593;' : '&#8595;';
    document.getElementById('student-no-sort-icon').innerHTML = '&#8597;';
    App.applyAdminFilters();
  };

  // ---------- Slide panel ----------
  App.openSlidePanel = async function (studentNo, subject) {
    let student = null;
    for (let i = 0; i < state.currentAdminData.length; i++) {
      const s = state.currentAdminData[i];
      if (String(s.studentNumber) === String(studentNo) && (s.subject === subject || subject === 'roster')) {
        student = s;
        break;
      }
    }
    
    if (!student) {
      student = { studentNumber: studentNo, name: "", section: "", subject: subject };
    }

    state.activeManageStudentId = studentNo;
    state.activeManageSubject = subject;

    document.getElementById('panel-old-student-id').value = studentNo;
    document.getElementById('panel-student-id').value = studentNo;
    document.getElementById('panel-old-student-subject').value = subject;
    document.getElementById('panel-student-name').value = student.name;
    document.getElementById('panel-student-section').value = student.section;

    const res = await App.apiCall({ action: "getStudent", studentNumber: studentNo });
    state.activeManageStudentData = (res && res.success) ? res : { subjects: {} };
    const enrolled = Object.keys(state.activeManageStudentData.subjects || {});
    
    const cbContainer = document.getElementById('panel-subject-checkboxes');
    if (cbContainer) {
      cbContainer.innerHTML = state.availableSubjects.map(s => {
        const checked = enrolled.includes(s) ? 'checked' : '';
        return '<label class="font-medium text-sm text-slate-600 flex items-center cursor-pointer">' +
          '<input type="checkbox" value="' + App.esc(s) + '" class="mr-2 accent-indigo-600 w-4 h-4" ' + checked + '> ' + App.esc(s) +
        '</label>';
      }).join('');
    }

    const subjSelect = document.getElementById('panel-student-subject');
    const labelEl = document.getElementById('panel-subject-label');
    
    if (subjSelect && labelEl) {
      if (subjSelect.parentElement) {
         subjSelect.parentElement.classList.add('hidden');
      }
      labelEl.innerHTML = '';
      labelEl.appendChild(subjSelect);
      
      subjSelect.className = 'bg-indigo-50 border border-indigo-100 rounded-lg px-2 py-1 text-xs font-bold text-indigo-700 outline-none focus:border-indigo-500 cursor-pointer';
      
      if (enrolled.length > 0) {
        subjSelect.innerHTML = enrolled.map(s => '<option value="' + App.esc(s) + '">' + App.esc(s) + '</option>').join('');
        let targetSubject = subject === 'roster' ? enrolled[0] : subject;
        if (!enrolled.includes(targetSubject)) targetSubject = enrolled[0];
        subjSelect.value = targetSubject;
        App.populatePanelGrades(targetSubject);
      } else {
        subjSelect.innerHTML = '<option value="">No subjects enrolled</option>';
        App.populatePanelGrades('');
      }
    }

    document.getElementById('panel-header-name').textContent = student.name || 'Student';
    document.getElementById('panel-header-id').textContent = 'ID: ' + student.studentNumber;

    // Add report card button
    const deleteBtn = document.getElementById('panel-delete-btn');
    if (deleteBtn && !document.getElementById('panel-print-report-btn')) {
      const printBtn = document.createElement('button');
      printBtn.id = 'panel-print-report-btn';
      printBtn.className = "w-full bg-slate-800 text-white px-4 py-3 rounded-xl font-bold text-sm shadow-md transition-all hover:bg-slate-700 mb-3";
      printBtn.innerText = "🖨️ Print Official Report Card";
      printBtn.onclick = App.printTeacherReportCard;
      deleteBtn.parentNode.insertBefore(printBtn, deleteBtn);
    }

    const b = document.getElementById('slide-panel-backdrop');
    const p = document.getElementById('slide-panel');
    b.classList.remove('hidden-screen');
    b.setAttribute('aria-hidden', 'false');
    setTimeout(() => {
      b.classList.remove('opacity-0');
      p.classList.remove('translate-x-full');
    }, 10);
    p.focus();
    App.snapshotModal(p);
  };
  
  App.closeSlidePanel = function () {
    const p = document.getElementById('slide-panel');
    if (!App.confirmDiscard(p, "You have unsaved changes in this panel. Discard them?")) return;
    const b = document.getElementById('slide-panel-backdrop');
    p.classList.add('translate-x-full');
    b.classList.add('opacity-0');
    b.setAttribute('aria-hidden', 'true');
    setTimeout(() => b.classList.add('hidden-screen'), 300);
  };

  App.populatePanelGrades = function(subject) {
    if (!subject || !state.activeManageStudentData || !state.activeManageStudentData.subjects[subject]) {
      document.getElementById('panel-q1').value = '';
      document.getElementById('panel-q2').value = '';
      document.getElementById('panel-q3').value = '';
      document.getElementById('panel-q4').value = '';
      return;
    }
    
    const subjData = state.activeManageStudentData.subjects[subject];
    const grades = (subjData && subjData.grades) ? subjData.grades : { q1: '', q2: '', q3: '', q4: '' };

    document.getElementById('panel-q1').value = grades.q1 !== null && grades.q1 !== undefined ? grades.q1 : '';
    document.getElementById('panel-q2').value = grades.q2 !== null && grades.q2 !== undefined ? grades.q2 : '';
    document.getElementById('panel-q3').value = grades.q3 !== null && grades.q3 !== undefined ? grades.q3 : '';
    document.getElementById('panel-q4').value = grades.q4 !== null && grades.q4 !== undefined ? grades.q4 : '';
  };

  App.savePanelInfo = async function () {
    const btn = document.getElementById('panel-save-info-btn');
    const newId = document.getElementById('panel-student-id').value.trim();
    const oldId = document.getElementById('panel-old-student-id').value;
    const newSubject = document.getElementById('panel-student-subject').value;
    const oldSubject = document.getElementById('panel-old-student-subject').value;

    const newData = {
      studentNumber: newId,
      name: document.getElementById('panel-student-name').value.trim(),
      section: document.getElementById('panel-student-section').value,
      subject: newSubject
    };

    await App.withButtonLoading(btn, async () => {
      const res = await App.apiCall({
        action: "updateStudentInfo", pin: state.adminPin,
        oldStudentNumber: oldId, oldSubject: oldSubject, newData: newData
      }, { retries: 1 });

      if (res.success) {
        App.invalidateActiveCache();
        await App.loadAdminDashboard();
        if (App.loadRoster) await App.loadRoster();
        state.activeManageStudentId = newId;
        state.activeManageSubject = newSubject;
        document.getElementById('panel-old-student-id').value = newId;
        document.getElementById('panel-old-student-subject').value = newSubject;
        document.getElementById('panel-subject-label').textContent = newSubject;
        App.showToast("Profile updated.");
        App.updateLastSavedTimestamp();
        
        App.snapshotModal(document.getElementById('slide-panel'));
        
      } else {
        App.showToast(res.message || "Failed to save.", "error");
      }
    }, { text: 'Saving...' });
  };

  App.savePanelEnrollments = async function () {
    const btn = document.getElementById('panel-save-enrollments-btn');
    const studentNumber = state.activeManageStudentId;
    const checkboxes = document.querySelectorAll('#panel-subject-checkboxes input:checked');
    const subjects = Array.from(checkboxes).map(cb => cb.value);

    const oldSubjects = Object.keys(state.activeManageStudentData?.subjects || {});
    const removed = oldSubjects.filter(s => !subjects.includes(s));

    if (removed.length > 0) {
      const confirmMsg = "Warning: You unchecked the following subject(s):\n\n" + 
                         "• " + removed.join("\n• ") + "\n\n" +
                         "This will permanently delete all grades and assessments for these subjects.\n\n" +
                         "Are you absolutely sure?";
      if (!confirm(confirmMsg)) {
        return;
      }
    }

    await App.withButtonLoading(btn, async () => {
      const res = await App.apiCall({
        action: "syncStudentEnrollments",
        studentNumber: studentNumber,
        subjects: subjects
      }, { retries: 1 });

      if (res.success) {
        App.showToast("Enrollments updated.");
        App.invalidateActiveCache();
        if (App.loadRoster) await App.loadRoster();
        await App.loadAdminDashboard();
        
        App.snapshotModal(document.getElementById('slide-panel'));
        App.closeSlidePanel();
      } else {
        App.showToast(res.message || "Failed to update.", "error");
      }
    }, { text: 'Saving...' });
  };

  App.savePanelGrades = async function () {
    const btn = document.getElementById('panel-save-grades-btn');
    const subjectToSave = document.getElementById('panel-student-subject').value;

    if (!subjectToSave || subjectToSave === 'roster') {
      App.showToast('Please select a specific subject from the dropdown first.', 'error');
      return;
    }

    const grades = {
      q1: document.getElementById('panel-q1').value,
      q2: document.getElementById('panel-q2').value,
      q3: document.getElementById('panel-q3').value,
      q4: document.getElementById('panel-q4').value
    };

    await App.withButtonLoading(btn, async () => {
      const res = await App.apiCall({
        action: "saveGrades", pin: state.adminPin,
        studentNumber: state.activeManageStudentId,
        subject: subjectToSave,
        grades: grades
      }, { retries: 1 });

      if (res.success) {
        if (state.activeManageStudentData && state.activeManageStudentData.subjects[subjectToSave]) {
          state.activeManageStudentData.subjects[subjectToSave].grades = {
             q1: grades.q1 === '' ? null : Number(grades.q1),
             q2: grades.q2 === '' ? null : Number(grades.q2),
             q3: grades.q3 === '' ? null : Number(grades.q3),
             q4: grades.q4 === '' ? null : Number(grades.q4),
          };
        }

        App.invalidateActiveCache();
        await App.loadAdminDashboard();
        if (App.loadRoster) await App.loadRoster();
        App.showToast("Grades saved.");
        App.updateLastSavedTimestamp();
        
        App.snapshotModal(document.getElementById('slide-panel'));
        
      } else {
        App.showToast(res.message || "Failed to save.", "error");
      }
    }, { text: 'Saving...' });
  };

  App.deleteStudentFromPanel = async function () {
    if (!confirm("Erase this student profile completely? This cannot be undone.")) return;

    const btn = document.getElementById('panel-delete-btn');

    await App.withButtonLoading(btn, async () => {
      App.invalidateAllCache();
      const res = await App.apiCall({
        action: "deleteStudent", pin: state.adminPin,
        studentNumber: state.activeManageStudentId
      }, { retries: 1 });

      if (res.success) {
        App.showToast("Student deleted.");
        App.updateLastSavedTimestamp();
        await App.loadAdminDashboard();
        if (App.loadRoster) await App.loadRoster();
        App.closeSlidePanel();
      } else {
        App.showToast(res.message || "Delete failed.", "error");
      }
    }, { text: 'Deleting...' });
  };

  App.printTeacherReportCard = function () {
    const data = state.activeManageStudentData;
    if (!data || !data.subjects) {
      App.showToast("No grade data to print.", "error");
      return;
    }

    let total = 0, count = 0;
    let rows = '';
    const credit = App.DEVELOPER_CREDIT;

    Object.entries(data.subjects).forEach(([subjName, info]) => {
      const g = info.grades;
      const fin = g.final;
      
      if (fin !== '' && fin !== null && !isNaN(fin)) {
        total += Number(fin);
        count++;
      }

      const hasQ = (val) => val !== undefined && val !== null && val !== '' && val !== '-';
      const missingCount = [!hasQ(g.q1), !hasQ(g.q2), !hasQ(g.q3), !hasQ(g.q4)].filter(Boolean).length;
      const dispRemarks = missingCount > 0 ? '-' : (g.remarks || '-');

      rows += '<tr>' +
        '<td style="border:1px solid #000; padding:6px; text-align:left;">' + App.esc(subjName) + '</td>' +
        '<td style="border:1px solid #000; padding:6px; text-align:center; font-weight:bold;">' + (fin || '-') + '</td>' +
        '<td style="border:1px solid #000; padding:6px; text-align:center;">' + App.getEquivalentGrade(fin) + '</td>' +
        '<td style="border:1px solid #000; padding:6px; text-align:center;">' + dispRemarks + '</td>' +
      '</tr>';
    });

    const gwa = count > 0 ? Math.round(total / count) : '-';
    const finalStatus = gwa !== '-' ? (gwa >= 75 ? 'PASSED' : 'FAILED') : '';

    const html = 
      '<div style="font-family:serif; padding:20px;">' +
        '<div style="text-align:center; margin-bottom:20px;">' +
          '<h2 style="margin:0; font-size:18px;">' + App.esc(credit.school) + '</h2>' +
          '<p style="margin:2px 0; font-size:12px;">' + App.esc(credit.schoolLocation) + '</p>' +
          '<h3 style="margin:10px 0 0 0; font-size:14px; text-transform:uppercase; text-decoration:underline;">Official Report Card</h3>' +
        '</div>' +
        
        '<table style="width:100%; font-size:12px; margin-bottom:15px;">' +
          '<tr>' +
            '<td style="text-align:left;"><b>Student Name:</b> ' + App.esc(data.name) + '</td>' +
            '<td style="text-align:right;"><b>Student No:</b> ' + App.esc(data.studentNumber) + '</td>' +
          '</tr>' +
          '<tr>' +
            '<td style="text-align:left;"><b>Section:</b> ' + App.esc(data.section) + '</td>' +
            '<td style="text-align:right;"><b>Date:</b> ' + new Date().toLocaleDateString() + '</td>' +
          '</tr>' +
        '</table>' +

        '<table style="width:100%; border-collapse:collapse; font-size:12px; margin-bottom:15px;">' +
          '<thead>' +
            '<tr style="background:#f1f5f9;">' +
              '<th style="border:1px solid #000; padding:6px; text-align:left;">Subject</th>' +
              '<th style="border:1px solid #000; padding:6px; width:60px;">Final</th>' +
              '<th style="border:1px solid #000; padding:6px; width:60px;">EQV</th>' +
              '<th style="border:1px solid #000; padding:6px; width:100px;">Remarks</th>' +
            '</tr>' +
          '</thead>' +
          '<tbody>' + rows + '</tbody>' +
        '</table>' +

        '<table style="width:100%; font-size:12px; font-weight:bold; margin-top:10px;">' +
          '<tr>' +
            '<td style="text-align:left;">General Weighted Average (GWA):</td>' +
            '<td style="text-align:right; font-size:14px;">' + gwa + '</td>' +
          '</tr>' +
          '<tr>' +
            '<td style="text-align:left;">Final Status:</td>' +
            '<td style="text-align:right;">' + finalStatus + '</td>' +
          '</tr>' +
        '</table>' +

        '<div style="margin-top:60px; font-size:11px;">' +
          '<table style="width:100%;">' +
            '<tr>' +
              '<td style="text-align:center; width:50%;">________________________<br><br>Adviser Signature</td>' +
              '<td style="text-align:center; width:50%;">________________________<br><br>Registrar Signature</td>' +
            '</tr>' +
          '</table>' +
        '</div>' +
      '</div>';

    const printArea = document.getElementById('grading-sheet-print-area');
    if (printArea) {
      printArea.innerHTML = html;
      window.print();
    }
  };

  // ---------- Add student ----------
  App.openAddStudentModal = async function () {
    document.getElementById('new-student-id').value = '';
    document.getElementById('new-student-name').value = '';
    
    App.invalidateSectionsCache();
    await App.fetchAllSectionsForDropdowns();
    
    document.getElementById('new-student-section').value = '';
    App.openModal(document.getElementById('add-student-modal'));
  };

  App.closeAddStudentModal = function () {
    const modal = document.getElementById('add-student-modal');
    if (!App.confirmDiscard(modal, "You have unsaved student details. Discard them?")) return;
    App.closeModal(modal);
  };

  App.saveNewStudent = async function () {
    const btn = document.getElementById('save-new-student-btn');
    const id = document.getElementById('new-student-id').value.trim();
    const name = document.getElementById('new-student-name').value.trim();
    
    const isAdmin = state.currentTeacher && state.currentTeacher.role === 'super_admin';
    const secEl = document.getElementById('new-student-section');
    const sec = secEl ? secEl.value.trim() : '';

    if (!id || !name) {
      App.showToast("Fill in the student number and name.", "error");
      return;
    }

    if (isAdmin && !sec) {
      App.showToast("Create a section first (Sections tab), then select it here.", "error");
      return;
    }

    await App.withButtonLoading(btn, async () => {
      const res = await App.apiCall({
        action: "addStudent", pin: state.adminPin,
        studentData: { 
          studentNumber: id, 
          name: name, 
          section: sec || 'Pending Assignment',
          enrolledSubjects: [] 
        }
      }, { retries: 1 });

      if (res.success) {
        App.showToast(res.message || "Student added to pool.");
        App.closeModal(document.getElementById('add-student-modal'));
        App.invalidateActiveCache();
        await App.loadAdminDashboard();
        if (App.loadRoster) await App.loadRoster();
        App.updateLastSavedTimestamp();
      } else {
        App.showToast(res.message || "Failed to save new student.", "error");
      }
    }, { text: 'Saving...' });
  };

})(window.App);