function stopAbout() {
  if (aboutCleanup) {
    aboutCleanup();
    aboutCleanup = null;
  }
}
