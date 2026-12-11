// ============================================================
// DRL Release — Home dashboard (Production / Test / All Users)
// Depends on common.js: getAppUrl, normalizeRow, showMessage,
// ShowDialog, JsonToDateTimeFormat, 'drl-version' ordering plug-in.
// NOTE: #btnAssign and dialog cancel/close are owned by
// AssignVersion.js — do NOT bind them here.
// ============================================================

// ============================================================
// ASSIGN VERSION FILTER — global custom search plugin.
// Only affects #tableAllList; other tables are untouched.
// Column index is resolved by data key, NOT hard-coded,
// so reordering columns cannot break the filter.
// ============================================================
$.fn.dataTable.ext.search.push(function (settings, data) {
    if (!settings.nTable || settings.nTable.id !== 'tableAllList') { return true; }

    var $table = $(settings.nTable);
    var $versionSel = $table.find('th .assign-version-filter');
    var $statusSel = $table.find('th .assign-status-filter');

    var versionFilter = $versionSel.length ? $versionSel.val() : '';
    var statusFilter = $statusSel.length ? $statusSel.val() : '';

    if (!versionFilter && !statusFilter) { return true; }

    // Resolve ASSIGN VERSION column index dynamically
    var idx = -1;
    var cols = settings.aoColumns || [];
    for (var i = 0; i < cols.length; i++) {
        if (cols[i].mData === 'AssignedVersionName') { idx = i; break; }
    }
    if (idx < 0) { return true; }

    var assignedName = (data[idx] === null || data[idx] === undefined) ? '' : String(data[idx]).trim();

    // 1. Version Filter Logic
    var versionMatch = true;
    if (versionFilter) {
        if (versionFilter.indexOf('!=') === 0) {
            versionMatch = (assignedName !== versionFilter.substring(2).trim());
        } else {
            versionMatch = (assignedName === versionFilter.substring(1).trim());
        }
    }

    // 2. Status Filter Logic
    var statusMatch = true;
    if (statusFilter) {
        var rowStatus = '';
        if (!assignedName) {
            rowStatus = 'Not assigned';
        } else {
            // Normalize the lookup key to match how _versionFlagsMap is populated
            var lookupName = assignedName;
            if (lookupName.indexOf("V_") === 0) {
                lookupName = lookupName.substring(2);
            }

            var flags = _versionFlagsMap[lookupName];
            
            if (flags) {
                // Check IsActive FIRST. If it's inactive, it must be filtered as "Inactive"
                // regardless of whether it was previously marked as a Production version.
                if (!flags.IsActive) {
                    rowStatus = 'Inactive';
                } else if (flags.IsProduction && flags.IsActive) {
                    rowStatus = 'Production';
                } else {
                    rowStatus = 'Active';
                }
            } else {
                rowStatus = 'Inactive';
            }
        }
        statusMatch = (rowStatus === statusFilter);
    }

    return versionMatch && statusMatch;
});

// ------------------------------------------------------------
// Anchor-safe busy state.
// ------------------------------------------------------------
function setAnchorBusy($btn, busy, busyText) {
    if (!$btn || !$btn.length) { return; }

    if (busy) {
        if ($btn.data('rl-busy') === true) { return; }
        $btn.data('rl-busy', true)
            .data('rl-html', $btn.html())
            .css({ 'pointer-events': 'none', 'opacity': '0.6' })
            .attr('aria-disabled', 'true');

        var $clone = $btn.clone();
        $clone.find('img').remove();
        var label = $.trim($clone.text());
        $btn.contents().filter(function () {
            return this.nodeType === 3 && $.trim(this.nodeValue).length > 0;
        }).last().each(function () {
            this.nodeValue = ' ' + (busyText || 'Working...');
        });
        $btn.data('rl-label', label);
    } else {
        var html = $btn.data('rl-html');
        if (html !== undefined) { $btn.html(html); }
        $btn.removeData('rl-busy').removeData('rl-html').removeData('rl-label')
            .css({ 'pointer-events': '', 'opacity': '' })
            .removeAttr('aria-disabled');
    }
}

// ============================================================
// VERSION FLAGS CACHE — fetched once, used by search plugin
// ============================================================
var _versionFlagsMap = {}; // { "1.9.87": { IsActive: true, IsProduction: true }, ... }
var _versionFlagsLoaded = false;

function loadVersionFlags(force) {
    if (_versionFlagsLoaded && !force) { return; }
    if (force) { _versionFlagsLoaded = false; _versionFlagsMap = {}; }
    $.ajax({
        type: "POST",
        url: getAppUrl("/Release/VersionList"),
        async: false,
        success: function (data) {
            console.log('DEBUG loadVersionFlags: Received', (data || []).length, 'versions');
            (data || []).forEach(function (v) {
                var name = (v.Version || v.version || "").toString().trim();
                if (name.indexOf("V_") === 0) { name = name.substring(2); }
                if (name) {
                    _versionFlagsMap[name] = {
                        IsActive: v.IsActive === true || v.IsActive === 1 || v.IsActive === "True" || v.isActive === true || v.isActive === 1,
                        IsProduction: v.IsProduction === true || v.IsProduction === 1 || v.IsProduction === "True" || v.isProduction === true || v.isProduction === 1
                    };
                }
            });
            _versionFlagsLoaded = true;
            console.log('DEBUG loadVersionFlags: Map populated with keys:', Object.keys(_versionFlagsMap));
            console.log('DEBUG loadVersionFlags: Sample entry for 1.9.87:', _versionFlagsMap['1.9.87']);
        },
        error: function () {
            console.error("Failed to load version flags");
            _versionFlagsLoaded = true;
        }
    });
}

// ------------------------------------------------------------
// PERSISTED SELECTION STATE
// ============================================================
var _selectionByTable = {
    '#tableProductionList': {},
    '#tableTestList': {},
    '#tableAllList': {}
};
var _lastSearchByTable = {};

function selectionSet(tableId) {
    return _selectionByTable[tableId] || (_selectionByTable[tableId] = {});
}

function clearSelection(tableId) {
    _selectionByTable[tableId] = {};
}

// ============================================================
// SELECT ALL
// ============================================================
function bindSelectAll(tableId) {
    var $table = $(tableId);
    var $headerCb = $table.find('thead .select-all-cb');

    // --- Direct hook on the global search input (reliable across DT versions) ---
    var $filterInput = $table.closest('.dataTables_wrapper').find('.dataTables_filter input');
    $filterInput.off('input.resetSel keyup.resetSel change.resetSel search.resetSel')
                .on('input.resetSel keyup.resetSel change.resetSel search.resetSel', function () {
                    clearSelection(tableId);
                    $headerCb.prop('checked', false).prop('indeterminate', false);
                    $table.find('tbody .row-checkbox').prop('checked', false);
                });

    // --- Handle draw events (pagination, sorting, search) ---
    $table.off('draw.selectAll').on('draw.selectAll', function () {
        var dt = $table.DataTable();
        var curSearch = dt.search();

        // Detect global-search change -> reset selection (header + rows)
        if (_lastSearchByTable[tableId] !== curSearch) {
            _lastSearchByTable[tableId] = curSearch;
            clearSelection(tableId);
            $headerCb.prop('checked', false).prop('indeterminate', false);
            $table.find('tbody .row-checkbox').prop('checked', false);
        }

        // Use setTimeout to ensure DOM is updated before applying selection
        setTimeout(function () {
            applySelectionToVisibleRows(tableId);
            syncSelectAllHeader(tableId);
        }, 0);
    });

    // --- Explicit handler for pagination changes ---
    $table.off('page.dt.selectAll').on('page.dt.selectAll', function () {
        setTimeout(function () {
            applySelectionToVisibleRows(tableId);
            syncSelectAllHeader(tableId);
        }, 50);
    });

    $headerCb.off('change.selectAll').on('change.selectAll', function () {
        var checked = this.checked;
        var dt = $table.DataTable();
        var sel = selectionSet(tableId);
        // Select ALL filtered rows across ALL pages, not just current
        dt.rows({ search: 'applied' }).every(function () {
            var row = normalizeRow(this.data());
            if (row && row.UserID) {
                if (checked) { sel[row.UserID] = true; }
                else         { delete sel[row.UserID]; }
            }
        });
        applySelectionToVisibleRows(tableId);
        syncSelectAllHeader(tableId);
    });

    $table.off('change.selectAllRow').on('change.selectAllRow', 'tbody .row-checkbox', function () {
        var $row = $(this).closest('tr');
        var dt = $table.DataTable();
        var row = normalizeRow(dt.row($row).data());
        if (!row || !row.UserID) { return; }
        var sel = selectionSet(tableId);
        if (this.checked) { sel[row.UserID] = true; }
        else              { delete sel[row.UserID]; }
        syncSelectAllHeader(tableId);
    });
}

function applySelectionToVisibleRows(tableId) {
    var $table = $(tableId);
    var dt = $table.DataTable();
    var sel = selectionSet(tableId);
    dt.rows({ search: 'applied', page: 'current' }).every(function () {
        var row = normalizeRow(this.data());
        var $tr = $(this.node());
        var $cb = $tr.find('.row-checkbox');
        if (row && sel[row.UserID]) { $cb.prop('checked', true); }
        else                        { $cb.prop('checked', false); }
    });
}

function syncSelectAllHeader(tableId) {
    var $table = $(tableId);
    var dt = $table.DataTable();
    var sel = selectionSet(tableId);
    var allRows = dt.rows({ search: 'applied' }).data();
    var total = allRows.length;
    var $headerCb = $table.find('thead .select-all-cb');
    if (total === 0) {
        $headerCb.prop('checked', false).prop('indeterminate', false);
        return;
    }
    var checked = 0;
    allRows.each(function (raw) {
        var row = normalizeRow(raw);
        if (row && sel[row.UserID]) { checked++; }
    });
    $headerCb.prop('checked', checked === total)
             .prop('indeterminate', checked > 0 && checked < total);
}

// ============================================================
// TABLE ID MAPPING
// ============================================================
function tableIdForType(versionType) {
    return versionType === "Test" ? "#tableTestList"
        : (versionType === "All" ? "#tableAllList" : "#tableProductionList");
}

// ============================================================
// GRID CSS HELPERS
// ============================================================
function ApplyCssOnList(versiontype) {
    var id = versiontype === "Test" ? "tableTestList"
        : (versiontype === "All" ? "tableAllList" : "tableProductionList");

    if ($("#" + id + " tbody tr").length === 0) { return; }

    $("#" + id + " thead tr").each(function () {
        $(this).children('th').eq(0)
            .removeClass("sorting sorting_asc sorting_desc")
            .addClass("sorting_disabled");
        $(this).children('th').eq(2).addClass("td-username");
    });

    $("#" + id + " tbody tr").each(function () {
        $(this).children('td').eq(2).addClass("td-username");
    });
}

// ============================================================
// GRID BINDING — 7 columns, 3 aligned arrays (columns, columnDefs, w)
// ============================================================
function RebindProductionVersionList() { BindUserTable('#tableProductionList', getAppUrl('/Release/ProductionList'), "Production"); }
function RebindTestVersionList() { BindUserTable('#tableTestList', getAppUrl('/Release/TestList'), "Test"); }
function RebindAllVersionList() { loadVersionFlags(true); BindUserTable('#tableAllList', getAppUrl('/Release/AllUserList'), "All"); }

function BindUserTable(tableId, apiUrl, cssType) {
    clearSelection(tableId);

    var isAll = cssType === "All";

    // Column order per tab (7 columns, 3 aligned arrays):
    //   All tab : 0 cb, 1 USER ID, 2 USER NAME, 3 CURRENT VERSION,
    //             4 UPDATED, 5 IPAD LOGIN, 6 ASSIGN VERSION (last)
    //   others  : ... 5 ASSIGN VERSION, 6 IPAD LOGIN (last)
    // All tab widths: 5+8+15+10+8+22+32 = 100
    // Default widths: 5+10+20+15+10+15+25 = 100
    var w = isAll
        ? ["5%", "8%", "15%", "10%", "8%", "22%", "32%"]
        : ["5%", "10%", "20%", "15%", "10%", "15%", "25%"];

    var colAssign = { title: "ASSIGN VERSION", data: 'AssignedVersionName', type: 'drl-version' };
    var colIpad   = { title: "IPAD LOGIN", data: 'LastLoginDateTime', render: function (d) { return JsonToDateTimeFormat(d); } };

    $.ajax({
        type: "POST",
        url: apiUrl,
        data: {},
        async: false,
        success: function (data) {
            var rows = (data || []).map(normalizeRow);
            $(tableId).DataTable({
                destroy: true,
                data: rows,
                autoWidth: false,
                initComplete: function (settings) {
                    ApplyCssOnList(cssType);
                    bindSelectAll(tableId);
                    if (isAll) {
                        initAssignVersionFilter(new $.fn.dataTable.Api(settings));
                    }
                },
                columnDefs: [
                    { width: w[0], targets: 0, orderable: false },
                    { width: w[1], targets: 1 },
                    { width: w[2], targets: 2 },
                    { width: w[3], targets: 3 },
                    { width: w[4], targets: 4 },
                    { width: w[5], targets: 5 },
                    { width: w[6], targets: 6 }
                ],
                columns: [
                    {
                        targets: 0,
                        sortable: false,
                        title: '<input type="checkbox" class="select-all-cb" title="Select all users" />',
                        defaultContent: '<input type="checkbox" class="row-checkbox"/>'
                    },
                    { title: "USER ID", data: 'UserID', type: 'num' },
                    { title: "USER NAME", data: null, render: function (d, t, row) {
                        return (row.FirstName || '') + ' ' + (row.LastName || '');
                    }},
                    { title: "CURRENT VERSION", data: 'CurrentVersionName', type: 'drl-version' },
                    { title: "UPDATED", data: 'IsUpdated', render: function (d) { return d ? 'Yes' : 'No'; } },
                    (isAll ? colIpad : colAssign),
                    (isAll ? colAssign : colIpad)
                ]
            });
        },
        error: function () { showMessage("Error loading " + cssType + " list.", true); }
    });
}

// ============================================================
// ASSIGN VERSION FILTER — inline in header cell
// "ASSIGN VERSION : [ All Versions ▾ ] [ All Statuses ▾ ]"
// ============================================================
function initAssignVersionFilter(api) {
    // Resolve ASSIGN VERSION column index dynamically (survives reordering)
    var settings = api.settings()[0];
    var cols = settings.aoColumns || [];
    var idx = -1;
    for (var i = 0; i < cols.length; i++) {
        if (cols[i].mData === 'AssignedVersionName') { idx = i; break; }
    }
    if (idx < 0) { return; }

    var th = $(api.column(idx).header());
    th.addClass('assign-filter-header');

    if (th.find('.assign-col-label').length === 0) {
        th.contents().filter(function () {
            return this.nodeType === 3 && $.trim(this.nodeValue).length > 0;
        }).wrap('<span class="assign-col-label"></span>');
    }
    var $label = th.find('.assign-col-label');

    if ($label.parent('.assign-filter-wrap').length === 0) {
        $label.wrap('<span class="assign-filter-wrap"></span>');
    }
    var $wrap = $label.parent('.assign-filter-wrap');

    // NEW: Get table ID for clearing selection
    var tableId = '#' + api.table().node().id;
    var $table = $(tableId);
    var $headerCb = $table.find('thead .select-all-cb');

    // 1. Version Dropdown
    var $versionSelect = $wrap.find('.assign-version-filter');
    if ($versionSelect.length === 0) {
        $versionSelect = $('<select class="assign-version-filter" title="Filter by Version">' +
                           '<option value="">All Versions</option></select>');
        $wrap.append($versionSelect);
        $versionSelect.on('click change', function (e) { e.stopPropagation(); });
        // MODIFIED: Clear selection and explicitly uncheck all row checkboxes
        $versionSelect.on('change', function () {
            clearSelection(tableId);
            $headerCb.prop('checked', false).prop('indeterminate', false);
            $table.find('tbody .row-checkbox').prop('checked', false);
            api.draw();
        });
    }

    // 2. Status Dropdown
    var $statusSelect = $wrap.find('.assign-status-filter');
    if ($statusSelect.length === 0) {
        $statusSelect = $('<select class="assign-status-filter" title="Filter by Status">' +
                          '<option value="">All Statuses</option>' +
                          '<option value="Production">Production</option>' +
                          '<option value="Active">Active</option>' +
                          '<option value="Inactive">Inactive</option>' +
                          '<option value="Not assigned">Not assigned</option>' +
                          '</select>');
        $wrap.append($statusSelect);
        $statusSelect.on('click change', function (e) { e.stopPropagation(); });
        // MODIFIED: Clear selection and explicitly uncheck all row checkboxes
        $statusSelect.on('change', function () {
            clearSelection(tableId);
            $headerCb.prop('checked', false).prop('indeterminate', false);
            $table.find('tbody .row-checkbox').prop('checked', false);
            loadVersionFlags(true);
            api.draw();
        });
    }

    // Rebuild version options from current data
    $versionSelect.find('option').not(':first').remove();
    var versions = [];
    api.rows().every(function () {
        var d = this.data();
        var v = (d && d.AssignedVersionName) ? String(d.AssignedVersionName).trim() : '';
        if (v && versions.indexOf(v) === -1) { versions.push(v); }
    });
    versions.sort();
    $.each(versions, function (_, v) {
        $versionSelect.append('<option value="=' + v + '">= ' + v + '</option>');
        $versionSelect.append('<option value="!=' + v + '">!= ' + v + '</option>');
    });
}

// ============================================================
// ASSIGN VERSION POPUP
// ============================================================
function ShowAssignVersionPopup(versionType, done) {
    var tableId = tableIdForType(versionType);

    if (!$.fn.DataTable.isDataTable(tableId)) {
        showMessage("The list is still loading. Please try again.", true);
        if (done) { done(); }
        return;
    }

    var table = $(tableId).DataTable();
    var sel = selectionSet(tableId);
    var selectedIds = Object.keys(sel).map(function (k) { return parseInt(k, 10); });

    if (selectedIds.length === 0) {
        showMessage("Please select at least one user to assign a version.", true);
        if (done) { done(); }
        return;
    }

    var userIds = [], userNames = [], currentVersions = [], currentVersionIds = [];
    table.rows({ search: 'applied' }).every(function () {
        var row = normalizeRow(this.data());
        if (!row) { return; }
        if (sel[row.UserID]) {
            userIds.push(row.UserID);
            userNames.push($.trim((row.FirstName || '') + ' ' + (row.LastName || '')));
            currentVersions.push(row.CurrentVersionName || "0");
            currentVersionIds.push(row.CurrentVersion);
        }
    });

    $.ajax({
        type: "POST",
        url: getAppUrl("/Release/PopupAssignVersion"),
        traditional: true,
        data: {
            versionType: versionType,
            userIdList: userIds,
            userNameList: userNames,
            userCurrentVersions: currentVersions,
            currentVersionIdList: currentVersionIds
        },
        success: function (html) {
            $('#AssignVersion_dialog').html(html);
            ShowDialog(false, "AssignVersion_dialog");
            clearSelection(tableId);
            applySelectionToVisibleRows(tableId);
            syncSelectAllHeader(tableId);
        },
        error: function () {
            showMessage("Error loading assign version dialog.", true);
        },
        complete: function () {
            if (done) { done(); }
        }
    }); // <--- FIXED: Added the missing '}' before ')'
}

// ============================================================
// EXPORT CSV
// ============================================================
function exportTableToCSV(tableId, filename) {
    if (!$.fn.DataTable.isDataTable(tableId)) {
        showMessage("The list is still loading. Please try again.", true);
        return;
    }

    var table = $(tableId).DataTable();
    var rows = table.rows({ search: 'applied', order: 'applied' }).data();

    if (!rows || rows.length === 0) {
        showMessage("No data to export.", true);
        return;
    }

    function cell(value) {
        if (value === null || value === undefined) { return '""'; }
        return '"' + String(value).replace(/"/g, '""') + '"';
    }

    var lines = [];
    lines.push([
        '"USER ID"', '"USER NAME"', '"CURRENT VERSION"', '"UPDATED"',
        '"ASSIGN VERSION"', '"IPAD LOGIN"'
    ].join(','));

    rows.each(function (raw) {
        var row = normalizeRow(raw);
        var fullName = $.trim((row.FirstName || '') + ' ' + (row.LastName || ''));
        lines.push([
            cell(row.UserID),
            cell(fullName),
            cell(row.CurrentVersionName),
            cell(row.IsUpdated ? 'Yes' : 'No'),
            cell(row.AssignedVersionName),
            cell(JsonToDateTimeFormat(row.LastLoginDateTime))
        ].join(','));
    });

    var payload = '\uFEFF' + lines.join('\r\n');
    var blob = new Blob([payload], { type: 'text/csv;charset=utf-8;' });

    if (window.navigator && window.navigator.msSaveOrOpenBlob) {
        window.navigator.msSaveOrOpenBlob(blob, filename);
        return;
    }

    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
}

function exportFileName(prefix) {
    var d = new Date();
    var mm = ('0' + (d.getMonth() + 1)).slice(-2);
    var dd = ('0' + d.getDate()).slice(-2);
    return prefix + '_' + d.getFullYear() + '-' + mm + '-' + dd + '.csv';
}

// ============================================================
// DOCUMENT READY
// ============================================================
$(document).ready(function () {

    // ---- legacy tab switching ----
    $('.nav-tabs a').off('click.rlIndex').on('click.rlIndex', function (e) {
        e.preventDefault();
        var target = $(this).attr('href');
        var $pane = $('.tabs ' + target);
        if (!$pane.length) { return; }

        $pane.siblings('.tab-pane').stop(true, true).slideUp(300);
        $pane.stop(true, true).delay(300).slideDown(300, function () {
            $pane.find('table.display').each(function () {
                if ($.fn.DataTable.isDataTable(this)) {
                    $(this).DataTable().columns.adjust();
                }
            });
        });

        $(this).parent('li').addClass('active').siblings().removeClass('active');
    });

    // ---- refresh ----
    $('#btnProductionRefresh').off('click.rlIndex').on('click.rlIndex', function (e) {
        e.preventDefault();
        var $b = $(this);
        setAnchorBusy($b, true, 'Refreshing...');
        RebindProductionVersionList();
        setAnchorBusy($b, false);
    });

    $('#btnTestRefresh').off('click.rlIndex').on('click.rlIndex', function (e) {
        e.preventDefault();
        var $b = $(this);
        setAnchorBusy($b, true, 'Refreshing...');
        RebindTestVersionList();
        setAnchorBusy($b, false);
    });

    $('#btnAllUserRefresh').off('click.rlIndex').on('click.rlIndex', function (e) {
        e.preventDefault();
        var $b = $(this);
        setAnchorBusy($b, true, 'Refreshing...');
        RebindAllVersionList();
        setAnchorBusy($b, false);
    });

    // ---- assign version (opens popup) ----
    $('#btnProductionAssignVersion').off('click.rlIndex').on('click.rlIndex', function (e) {
        e.preventDefault();
        var $b = $(this);
        setAnchorBusy($b, true, 'Loading...');
        ShowAssignVersionPopup("Production", function () { setAnchorBusy($b, false); });
    });

    $('#btnTestAssignVersion').off('click.rlIndex').on('click.rlIndex', function (e) {
        e.preventDefault();
        var $b = $(this);
        setAnchorBusy($b, true, 'Loading...');
        ShowAssignVersionPopup("Test", function () { setAnchorBusy($b, false); });
    });

    $('#btnAllUserAssignVersion').off('click.rlIndex').on('click.rlIndex', function (e) {
        e.preventDefault();
        var $b = $(this);
        setAnchorBusy($b, true, 'Loading...');
        ShowAssignVersionPopup("All", function () { setAnchorBusy($b, false); });
    });

    // ---- export csv ----
    $('#btnProductionExport').off('click.rlIndex').on('click.rlIndex', function (e) {
        e.preventDefault();
        exportTableToCSV('#tableProductionList', exportFileName('ProductionVersionUsers'));
    });

    $('#btnTestExport').off('click.rlIndex').on('click.rlIndex', function (e) {
        e.preventDefault();
        exportTableToCSV('#tableTestList', exportFileName('TestVersionUsers'));
    });

    $('#btnAllUserExport').off('click.rlIndex').on('click.rlIndex', function (e) {
        e.preventDefault();
        exportTableToCSV('#tableAllList', exportFileName('AllUsers'));
    });

    // ---- initial load ----
    // loadVersionFlags();   // removed — RebindAllVersionList() now forces a fresh fetch
    RebindProductionVersionList();
    RebindTestVersionList();
    RebindAllVersionList();
});
