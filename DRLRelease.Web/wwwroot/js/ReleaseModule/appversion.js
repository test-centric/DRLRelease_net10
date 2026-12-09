// AppVersions page script
// VERSION ordering uses the shared 'drl-version' plug-in in common.js

// ============================================================
// COPY-TO-CLIPBOARD — delegated handler (rows are rebuilt on
// every BindList, so we bind once on document).
// ============================================================
$(document).on('click', '.btn-copy-url', function (e) {
    e.stopPropagation();
    var $btn = $(this);
    var $cell = $btn.closest('.url-cell');
    var url = $cell.data('url');
    if (!url) { return; }

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () {
            onUrlCopied($btn);
        }).catch(function () {
            fallbackCopyUrl(url, $btn);
        });
    } else {
        fallbackCopyUrl(url, $btn);
    }
});

function onUrlCopied($btn) {
    $btn.addClass('copied').find('.copy-icon').text('✓');
    showMessage('URL copied to clipboard', false);
    setTimeout(function () {
        $btn.removeClass('copied').find('.copy-icon').text('📋');
    }, 2000);
}

function fallbackCopyUrl(text, $btn) {
    var $ta = $('<textarea>').val(text).css({
        position: 'fixed',
        left: '-9999px',
        top: '-9999px',
        opacity: '0'
    }).appendTo('body').select();
    try {
        var ok = document.execCommand('copy');
        if (ok) { onUrlCopied($btn); }
        else    { showMessage('Failed to copy URL', true); }
    } catch (e) {
        showMessage('Failed to copy URL', true);
    }
    $ta.remove();
}

// ============================================================
// TABLE BINDING
// ============================================================
function BindList() {
    $.ajax({
        type: "POST",
        url: getAppUrl("/Release/VersionList"),
        data: {},
        async: false,
        success: function (data) {
            $('#tableVersionList').DataTable({
                destroy: true,
                data: data,
                autoWidth: false,
                columnDefs: [
                    { width: "6%",  targets: 0 }, // ID
                    { width: "10%", targets: 1 }, // VERSION
                    { width: "42%", targets: 2 }, // DOWNLOADURL (longest)
                    { width: "10%", targets: 3 }, // IS PRODUCTION
                    { width: "8%",  targets: 4 }, // ACTIVE
                    { width: "12%", targets: 5 }, // WHATS NEW
                    { width: "12%", targets: 6 }  // ACTION
                ],
                order: [[0, 'desc']],
                columns: [
                    { title: "ID", data: 'AppVersionID', type: 'num' },
                    { title: "VERSION", data: 'Version', type: 'drl-version' },
                    {
                        title: "DOWNLOAD URL",
                        data: 'DownloadURL',
                        orderable: false,
                        render: function (data, type, row) {
                            if (!data) { return ''; }
                            var full = String(data);
                            var display = full.length > 65 ? full.substring(0, 65) + '…' : full;
                            // Escape for safe HTML attribute
                            var safe = full.replace(/&/g, '&amp;')
                                           .replace(/"/g, '&quot;')
                                           .replace(/'/g, '&#39;')
                                           .replace(/</g, '&lt;')
                                           .replace(/>/g, '&gt;');
                            return '<div class="url-cell" data-url="' + safe + '">' +
                                   '<span class="url-text" title="' + safe + '">' + display + '</span>' +
                                   '<button type="button" class="btn-copy-url" title="Copy full URL">' +
                                   '<span class="copy-icon">📋</span></button>' +
                                   '</div>';
                        }
                    },
                    {
                        title: "IS PRODUCTION",
                        data: null,
                        render: function (data, type, row) {
                            return row.IsProduction ? '<span>Yes</span>' : '<span>No</span>';
                        }
                    },
                    {
                        title: "ACTIVE",
                        data: null,
                        render: function (data, type, row) {
                            return row.IsActive ? '<span>Yes</span>' : '<span>No</span>';
                        }
                    },
                    { title: "WHATS NEW", data: 'WhatsNew' },
                    {
                        title: "ACTION",
                        data: null,
                        render: function (data, type, row) {
                            if (row.IsActive) {
                                return '<a href="javascript:void(0)" onclick="updatestatus(' + row.AppVersionID + ',0,this)">InActive</a>';
                            } else {
                                return '<a href="javascript:void(0)" onclick="updatestatus(' + row.AppVersionID + ',1,this)">Active</a>';
                            }
                        }
                    }
                ]
            });

            if (typeof applyalignment === 'function') { applyalignment(); }
        }
    });
}

$(document).ready(function () {
    BindList();
});

function updatestatus(aapVersionId, status, el) {
    var $link = $(el);
    if ($link.data('busy') === true) { return; }

    var originalText = $link.text();
    $link.data('busy', true)
        .text('Saving...')
        .css('pointer-events', 'none')
        .css('opacity', '0.6');

    function restore() {
        $link.data('busy', false)
            .text(originalText)
            .css('pointer-events', 'auto')
            .css('opacity', '1');
    }

    $.ajax({
        type: "POST",
        url: getAppUrl("/Release/UpdateAppVersion"),
        traditional: true,
        data: { aapVersionId: aapVersionId, status: status },
        success: function (data) {
            if (data && data.Success) {
                showMessage("Application Version has been updated.", false);
                BindList();
            } else {
                showMessage('Error: ' + (data ? data.Message : 'unknown'), true);
                restore();
            }
        },
        error: function () {
            showMessage("An error occurred while updating the status.", true);
            restore();
        }
    });
}

function applyalignment() {
    if ($("#tableVersionList tbody tr").length > 0) {
        $("#tableVersionList thead tr").each(function () {
            $(this).children('th').eq(2).addClass("align_left");
            $(this).children('th').eq(5).addClass("align_left");
        });
        $("#tableVersionList tbody tr").each(function () {
            $(this).children('td').eq(2).addClass("align_left");
            $(this).children('td').eq(5).addClass('align_left');
        });
    }
}
