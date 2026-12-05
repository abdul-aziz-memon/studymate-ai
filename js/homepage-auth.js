import { getUserProfile } from "./local-db.js";

const authNavigationLink = document.getElementById("auth-navigation-link");

if (authNavigationLink) {
  getUserProfile().then((profile) => {
    if (!profile.displayName && !profile.name) return;
    authNavigationLink.href = "dashboard.html";
    authNavigationLink.setAttribute("aria-label", "Go to your StudyMate AI dashboard");
    const label = authNavigationLink.querySelector("span");
    if (label) label.textContent = "Dashboard";
  }).catch((error) => {
    console.error("Could not load the local study profile.", error);
  });
}
