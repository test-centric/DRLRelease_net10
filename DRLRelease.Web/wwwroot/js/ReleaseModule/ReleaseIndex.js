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
    var $versionSel = $table.find('th .multi-select-dropdown');
    var $statusSel = $table.find('th .assign-status-filter');

    var versionFilter = $versionSel.length ? $versionSel.find('.checkbox-list input[type="checkbox"]:checked').map(function() { return $(this).val(); }).get() : [];
    var statusFilter = $statusSel.length ? $statusSel.val() : '';

    if (versionFilter.length === 0 && !statusFilter) { return true; }

    // Resolve ASSIGN VERSION column index dynamically
    var idx = -1;
    var cols = settings.aoColumns || [];
    for (var i = 0; i < cols.length; i++) {
        if (cols[i].mData === 'AssignedVersionName') { idx = i; break; }
    }
    if (idx < 0) { return true; }

    var assignedName = (data[idx] === null || data[idx] === undefined) ? '' : String(data[idx]).trim();

    // 1. Version Filter Logic (Multi-Select OR logic)
    var versionMatch = true;
    if (versionFilter.length > 0) {
        versionMatch = (versionFilter.indexOf(assignedName) !== -1);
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

    // --- 1. Global Search Input Hook (Clear Everything) ---
    var $filterInput = $table.closest('.dataTables_wrapper').find('.dataTables_filter input');
    $filterInput.off('input.resetSel keyup.resetSel change.resetSel')
                .on('input.resetSel keyup.resetSel change.resetSel', function () {
                    // Clear selection
                    clearSelection(tableId);
                    $headerCb.prop('checked', false).prop('indeterminate', false);
                    $table.find('tbody .row-checkbox').prop('checked', false);

                    // Clear version filter dropdown
                    var $multiSelect = $table.find('th .multi-select-dropdown');
                    if ($multiSelect.length) {
                        $multiSelect.find('.checkbox-list input[type="checkbox"]').prop('checked', false);
                        $multiSelect.find('.dropdown-trigger').text('All Versions');
                    }

                    // Clear status filter dropdown
                    var $statusSelect = $table.find('th .assign-status-filter');
                    if ($statusSelect.length) {
                        $statusSelect.val('');
                    }

                    // Trigger filter update
                    var api = $table.DataTable();
                    api.draw();
                });

    // --- 2. Draw Event Handler (Async - handles filtering, sorting, initial load) ---
    // Use setTimeout to ensure new rows are rendered before we apply selection state
    $table.off('draw.selectAll').on('draw.selectAll', function () {
        setTimeout(function () {
            applySelectionToVisibleRows(tableId);
            syncSelectAllHeader(tableId);
        }, 50);
    });

    // --- 3. Page Change Event Handler (Async - handles pagination) ---
    $table.off('page.dt.selectAll').on('page.dt.selectAll', function () {
        setTimeout(function () {
            applySelectionToVisibleRows(tableId);
            syncSelectAllHeader(tableId);
        }, 50);
    });

    // --- 4. Header Checkbox Change (Select All Pages) ---
    $headerCb.off('change.selectAll').on('change.selectAll', function () {
        var checked = this.checked;
        var dt = $table.DataTable();
        var sel = selectionSet(tableId);
        
        dt.rows({ search: 'applied' }).every(function () {
            var row = normalizeRow(this.data());
            if (row && row.UserID) {
                if (checked) { sel[row.UserID] = true; }
                else         { delete sel[row.UserID]; }
            }
        });
        
        setTimeout(function () {
            applySelectionToVisibleRows(tableId);
            syncSelectAllHeader(tableId);
        }, 50);
    });

    // --- 5. Individual Row Checkbox Change ---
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

    // Get table ID for clearing selection
    var tableId = '#' + api.table().node().id;
    var $table = $(tableId);
    var $headerCb = $table.find('thead .select-all-cb');

    // --- Helper: Clear selection and uncheck all rows ---
    function clearSelectionAndRows() {
        clearSelection(tableId);
        $headerCb.prop('checked', false).prop('indeterminate', false);
        $table.find('tbody .row-checkbox').prop('checked', false);
    }

    // --- Helper: Get selected versions from checkboxes ---
    function getSelectedVersions() {
        var selected = [];
        $wrap.find('.checkbox-list input[type="checkbox"]:checked').each(function () {
            selected.push($(this).val());
        });
        return selected;
    }

    // --- Helper: Update trigger button text ---
    function updateTriggerText() {
        var count = getSelectedVersions().length;
        var $trigger = $wrap.find('.dropdown-trigger');
        if (count === 0) {
            $trigger.text('All Versions');
        } else if (count === 1) {
            $trigger.text('1 version selected');
        } else {
            $trigger.text(count + ' versions selected');
        }
    }

    // --- Helper: Rebuild checkbox list from current data ---
    function rebuildCheckboxList() {
        var $checkboxList = $wrap.find('.checkbox-list');
        $checkboxList.empty();

        var versions = [];
        api.rows().every(function () {
            var d = this.data();
            var v = (d && d.AssignedVersionName) ? String(d.AssignedVersionName).trim() : '';
            if (v && versions.indexOf(v) === -1) { versions.push(v); }
        });
        versions.sort();

        // --- NEW: Disable trigger if no versions exist ---
        if (versions.length === 0) {
            $trigger.prop('disabled', true).addClass('disabled').css({ 'opacity': '0.5', 'cursor': 'not-allowed' });
            $multiSelect.find('.select-all-btn, .clear-all-btn').prop('disabled', true);
            return; // Stop here, don't build empty list
        } else {
            $trigger.prop('disabled', false).removeClass('disabled').css({ 'opacity': '', 'cursor': '' });
            $multiSelect.find('.select-all-btn, .clear-all-btn').prop('disabled', false);
        }
        // --------------------------------------------------

        $.each(versions, function (_, v) {
            $checkboxList.append(
                '<label><input type="checkbox" value="' + v + '"> ' + v + '</label>'
            );
        });

        // Bind change event to each checkbox
        $checkboxList.find('input[type="checkbox"]').on('change', function () {
            updateTriggerText();
            clearSelectionAndRows();
            api.draw();
        });
    }

    // --- 1. Build Multi-Select Dropdown ---
    var $multiSelect = $wrap.find('.multi-select-dropdown');
    if ($multiSelect.length === 0) {
        $multiSelect = $('<div class="multi-select-dropdown">' +
            '<button class="dropdown-trigger">All Versions</button>' +
            '<div class="dropdown-panel">' +
            '<div class="dropdown-actions">' +
            '<button class="select-all-btn">Select All</button>' +
            '<button class="clear-all-btn">Clear</button>' +
            '</div>' +
            '<div class="checkbox-list"></div>' +
            '</div>' +
            '</div>');
        $wrap.append($multiSelect);
    }

    var $trigger = $multiSelect.find('.dropdown-trigger');
    var $panel = $multiSelect.find('.dropdown-panel');

    // Toggle panel on trigger click
    $trigger.off('click.multiSelect').on('click.multiSelect', function (e) {
        if ($(this).prop('disabled')) { return; } // Prevent opening if disabled
        e.stopPropagation();
        $panel.toggleClass('show');
        if ($panel.hasClass('show')) {
            rebuildCheckboxList();
        }
    });

    // Prevent panel from closing when clicking inside
    $panel.on('click', function (e) {
        e.stopPropagation();
    });

    // Close panel when clicking outside
    $(document).off('click.multiSelectClose').on('click.multiSelectClose', function () {
        $panel.removeClass('show');
    });

    // --- 2. Select All Button ---
    $multiSelect.find('.select-all-btn').off('click.selectAllVersions').on('click.selectAllVersions', function (e) {
        e.stopPropagation();
        $panel.find('.checkbox-list input[type="checkbox"]').prop('checked', true);
        updateTriggerText();
        clearSelectionAndRows();
        api.draw();
    });

    // --- 3. Clear Button ---
    $multiSelect.find('.clear-all-btn').off('click.clearAllVersions').on('click.clearAllVersions', function (e) {
        e.stopPropagation();
        $panel.find('.checkbox-list input[type="checkbox"]').prop('checked', false);
        updateTriggerText();
        clearSelectionAndRows();
        api.draw();
    });

    // --- 4. Status Dropdown (Keep existing) ---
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
        $statusSelect.on('change', function () {
            clearSelectionAndRows();
            loadVersionFlags(true);
            api.draw();
        });
    }

    // Initial rebuild
    rebuildCheckboxList();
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
