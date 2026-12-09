using Microsoft.AspNetCore.Mvc.Rendering;
using System.Collections.Generic;

namespace DRLRelease.Web.Models
{
    public class AssignVersionModel
    {
        public string VersionType { get; set; }
        public string UserIDs { get; set; }
        public string UserNames { get; set; }

        // Display label: single version name, or "Multiple (N versions across M users)"
        public string CurrentVersionLabel { get; set; }

        // Comma-separated list of every selected user's own CurrentVersion ID
        public string CurrentVersionIdsCsv { get; set; }

        public bool IsDisabledButton { get; set; }
        public string ErrorMessage { get; set; }
        public SelectList AssignList { get; set; }
    }
}