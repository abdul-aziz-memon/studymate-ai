import { isCompleteUserProfile, loadCurrentUserProfile } from "./user-profile.js";
import { loadSavedQuizById, recordQuizCompletion, renderQuizWidget } from "./quiz.js";

document.addEventListener("DOMContentLoaded", async () => {
  const status = document.getElementById("quiz-page-status");
  const title = document.getElementById("quiz-page-title");
  const active = document.getElementById("quiz-page-active");
  const backLink = document.getElementById("quiz-back-link");
  const finishLink = document.getElementById("quiz-finish-link");
  const quizId = new URLSearchParams(window.location.search).get("id");
  const backUrl = "chat.html?view=quizzes";

  backLink.href = backUrl;
  finishLink.href = backUrl;
  if (!quizId) {
    status.textContent = "Choose a saved quiz from your Smart Quiz page to begin.";
    return;
  }

  try {
    const account = await loadCurrentUserProfile();
    if (account && !isCompleteUserProfile(account.profile)) {
      window.location.replace("/account");
      return;
    }

    const quiz = await loadSavedQuizById(quizId);
    title.textContent = quiz.title;
    status.textContent = "";
    renderQuizWidget(
      active,
      quiz,
      (score, answers) => recordQuizCompletion(quiz, score, answers),
      () => {
        finishLink.hidden = false;
      }
    );
  } catch (error) {
    status.textContent = error.message || "This quiz could not be opened.";
  }
});
