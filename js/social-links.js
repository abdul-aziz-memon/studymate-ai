document.querySelectorAll("[data-copy-discord]").forEach((button) => {
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText("@abdul_aziz_memon");
      button.textContent = "Copied!";
      button.setAttribute("aria-label", "Discord username copied");
    } catch (error) {
      console.error("Could not copy the Discord username.", error);
      button.textContent = "Copy failed";
      button.setAttribute("aria-label", "Could not copy Discord username");
    }

    window.setTimeout(() => {
      button.textContent = "Copy";
      button.setAttribute("aria-label", "Copy Discord username");
    }, 2000);
  });
});
