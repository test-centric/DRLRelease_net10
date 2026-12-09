// ============================================================
// DRL Release — Home dashboard (Production / Test / All Users)
// Depends on common.js: getAppUrl, normalizeRow, showMessage,
// ShowDialog, JsonToDateTimeFormat, 'drl-version' ordering plug-in.
// NOTE: #btnAssign and dialog cancel/close are owned by
// AssignVersion.js — do NOT bind them here.
// ============================================================

// ============================================================
// CUSTOM SEARCH PLUGIN FOR ASSIGN VERSION FILTER
// This plugin is registered once globally and applies to all
// DataTables. It only filters tables that have the
// .assign-version-filter dropdown.
// ============================================================
$.fn.dataTable.ext.search.push(function (settings, data, dataIndex, row) {
    var tableId = '#' + settings.sTableId;
    var $select = $(tableId + ' .assign-version-filter');
    
    // If this table doesn't have the filter, show all rows
    if ($select.length === 0) return true;
    
    var filterValue = $select.val();
    if (!filterValue) return true; // "All Versions" selected
    
    // data[5] is the "ASSIGN VERSION" column (index 5)
    var assignedVersion = (data[5] || '').toString().trim();
    
    if (filterValue.indexOf('!=') === 0) {
        // Not equal to: exclude rows matching this version
        var excludeVersion = filterValue.substring(2).trim();
        return assignedVersion !== excludeVersion;
    } else {
        // Equal to: show only rows matching this version
        return assignedVersion === filterValue;
    }
});

// ------------------------------------------------------------
// Anchor-safe busy state. common.js setButtonLoading uses .text(),
// which would destroy the <img> inside these <a class="btn"> elements,
// so the label is swapped on a cloned node instead.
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
// PERSISTED SELECTION STATE (across paging / sorting / filtering)
// Keyed by table selector so each tab keeps its own selection.
// ============================================================
var _selectionByTable = {
    '#tableProductionList': {},
    '#tableTestList': {},
    '#tableAllList': {}
};

function selectionSet(tableId) {
    return _selectionByTable[tableId] || (_selectionByTable[tableId] = {});
}

function clearSelection(tableId) {
    _selectionByTable[tableId] = {};
}

// ------------------------------------------------------------
// SELECT ALL — header checkbox toggles EVERY row in the dataset
// (not just the current page). Row clicks update the set.
// draw.dt re-applies state to visible rows after paging/sort/filter.
// ------------------------------------------------------------
function bindSelectAll(tableId) {
    var $table = $(tableId);
    var $headerCb = $table.find('thead .select-all-cb');

    // After every draw, re-apply checkbox states to visible rows
    $table.off('draw.selectAll').on('draw.selectAll', function () {
        applySelectionToVisibleRows(tableId);
        syncSelectAllHeader(tableId);
    });

    // Header click: toggle ALL rows in the entire (filtered) dataset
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
        applySelectionToVisibleRows(tableId);
        syncSelectAllHeader(tableId);
    });

    // Row click: toggle individual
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
// GRID BINDING
// ============================================================
function RebindProductionVersionList() { BindUserTable('#tableProductionList', getAppUrl('/Release/ProductionList'), "Production"); }
function RebindTestVersionList() { BindUserTable('#tableTestList', getAppUrl('/Release/TestList'), "Test"); }
function RebindAllVersionList() { BindUserTable('#tableAllList', getAppUrl('/Release/AllUserList'), "All"); }

function BindUserTable(tableId, apiUrl, cssType) {
    // Clear stale selection when the table is rebuilt
    clearSelection(tableId);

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
                columnDefs: [
                    { width: "5%", targets: 0, orderable: false },
                    { width: "10%", targets: 1 },
                    { width: "20%", targets: 2 },
                    { width: "15%", targets: 3 },
                    { width: "10%", targets: 4 },
                    { width: "15%", targets: 5 },
                    { width: "10%", targets: 6 },
                    { width: "0%", targets: 7, visible: false },
                    { width: "15%", targets: 8 }
                ],
                columns: [
                    // Header checkbox replaces the blank header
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
                    { title: "ASSIGN VERSION", data: 'AssignedVersionName', type: 'drl-version' },
                    { title: "IOS VERSION", data: 'IOSVersion' },
                    { title: "", data: 'CurrentVersion', visible: false },
                    { title: "IPAD LOGIN", data: 'LastLoginDateTime', render: function (d) { return JsonToDateTimeFormat(d); } }
                ]
            });
            ApplyCssOnList(cssType);
            
            // Initialize the Assign Version filter for the All Users tab
            if (cssType === "All") {
                initAssignVersionFilter(tableId);
            }
            
            bindSelectAll(tableId);
        },
        error: function () { showMessage("Error loading " + cssType + " list.", true); }
    });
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

function tableIdForType(versionType) {
    return versionType === "Test" ? "#tableTestList"
        : (versionType === "All" ? "#tableAllList" : "#tableProductionList");
}

// ============================================================
// ASSIGN VERSION FILTER — adds a dropdown filter to the
// "ASSIGN VERSION" column in the All Users DataTable
// ============================================================
function initAssignVersionFilter(tableId) {
    var table = $(tableId).DataTable();
    var $thead = $(tableId + ' thead');
    
    // Remove existing filter row if present (for refresh scenarios)
    $thead.find('tr.assign-filter-row').remove();
    
    // Clone the header row to create the filter row
    var $filterRow = $thead.find('tr').first().clone().addClass('assign-filter-row');
    
    // Clear all cells and remove sorting classes
    $filterRow.find('th').each(function () {
        $(this).empty()
            .removeClass('sorting sorting_asc sorting_desc sorting_disabled')
            .addClass('filter-cell');
    });
    
    // Find the "ASSIGN VERSION" column (index 5)
    var $assignTh = $filterRow.find('th').eq(5);
    
    // Create the dropdown
    var $select = $('<select class="form-control input-sm assign-version-filter">' +
        '<option value="">All Versions</option>' +
        '</select>');
    
    // Get unique assigned versions from the current data
    var uniqueVersions = [];
    table.rows().every(function () {
        var rowData = this.data();
        var version = (rowData && rowData.AssignedVersionName) ? rowData.AssignedVersionName.toString().trim() : '';
        if (version && uniqueVersions.indexOf(version) === -1) {
            uniqueVersions.push(version);
        }
    });
    
    // Sort versions
    uniqueVersions.sort();
    
    // Add options: = version and != version
    uniqueVersions.forEach(function (v) {
        $select.append('<option value="=' + v + '">= ' + v + '</option>');
        $select.append('<option value="!=' + v + '">!= ' + v + '</option>');
    });
    
    // Insert the dropdown into the "ASSIGN VERSION" column
    $assignTh.append($select);
    
    // Append the filter row to the thead
    $thead.append($filterRow);
    
    // Add change event to trigger table redraw
    $select.on('change', function () {
        table.draw();
    });
}

// ============================================================
// ASSIGN VERSION — open the popup for the selected users.
// Reads from _selectionByTable so it includes users from ALL pages.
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

    // Collect row data for every selected user (across all pages)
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
            // Clear selection once the popup has opened successfully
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
    });
}

// ============================================================
// EXPORT CSV — reads row OBJECTS by field name.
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
        '"ASSIGN VERSION"', '"IOS VERSION"', '"IPAD LOGIN"'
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
            cell(row.IOSVersion),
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
// DOCUMENT READY — bindings only.
// '.rlIndex' namespace + .off() makes re-binding idempotent.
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
    RebindProductionVersionList();
    RebindTestVersionList();
    RebindAllVersionList();
});