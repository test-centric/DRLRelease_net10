// Assign Version modal popup handlers

// --- Inline error helpers (scoped to the popup) ---
function showAssignError(msg) {
    var $err = $('#assignDialogError');
    if ($err.length) { $err.text(msg).show(); }
    else             { showMessage(msg, true); }   // fallback if container missing
}
function clearAssignError() {
    $('#assignDialogError').hide().text('');
}

$(document).on('click', '#btnassingdialogcancel, .dialog-close', function (e) {
    e.preventDefault();
    clearAssignError();
    HideDialog("AssignVersion_dialog");
});

// Clear the inline error as soon as the user picks a version
$(document).on('change', '#ddlAssignVersion', function () {
    if ($(this).val()) { clearAssignError(); }
});

$(document).on('click', '#btnAssign', function (e) {
    e.preventDefault();
    var $btn = $(this);
    var assignedVersionId = parseInt($("#ddlAssignVersion").val(), 10);
    var userIdsText = $("#hiddenUserIds").val();
    var currentVersionIdsCsv = $("#CurrentVersionIds").val();   // "12,14,12,9,..."

    clearAssignError();   // reset before validating

    if (!assignedVersionId) {
        showAssignError("Please select a version to assign.");
        return;
    }
    if (!userIdsText) {
        showAssignError("No users selected.");
        return;
    }

    var userIds = userIdsText.split(' / ').map(function (id) {
        return parseInt(id.trim(), 10);
    });

    var userCurrentVersionIds = (currentVersionIdsCsv || '')
        .split(',')
        .map(function (id) { return parseInt(id.trim(), 10) || 0; });

    setButtonLoading($btn, true, 'Assigning...');

    $.ajax({
        type: "POST",
        url: getAppUrl("/Release/SaveAssignVersion"),
        traditional: true,
        data: {
            assignedVersionId: assignedVersionId,
            userIdList: userIds,
            userCurrentVersionIdList: userCurrentVersionIds   // list, not single
        },
        success: function (data) {
            if (data && data.success) {
                // Success: popup closes, banner on background page is appropriate
                showMessage("Version has been assigned to selected users.", false);
                HideDialog("AssignVersion_dialog");
                RebindProductionVersionList();
                RebindTestVersionList();
                RebindAllVersionList();
            } else {
                // Server-side failure: keep popup open, show inline
                showAssignError('Error: ' + (data ? data.message : 'unknown'));
            }
        },
        error: function () {
            // Network/server crash: keep popup open, show inline
            showAssignError("An error occurred while assigning the version.");
        },
        complete: function () {
            setButtonLoading($btn, false);
        }
    });
});
