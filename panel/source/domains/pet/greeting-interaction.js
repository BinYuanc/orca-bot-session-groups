let robotGreetTimer = null,
  lastGreet = 0;
function stopGreet() {
  clearTimeout(robotGreetTimer);
  robotGreetTimer = null;
  $('pixel-robot')?.removeAttribute('data-greet');
}
function greetRobot(ev) {
  const robot = $('pixel-robot');
  if (
    !robot ||
    busy ||
    !view ||
    document.hidden ||
    robot.dataset.greet === 'true' ||
    (ev?.type === 'pointerenter' && (ev.pointerType === 'touch' || Date.now() - lastGreet < 1400))
  )
    return;
  if (selectedPetPack()) {
    greetPetPack();
    return;
  }
  lastGreet = Date.now();
  robot.dataset.greet = 'true';
  robotGreetTimer = setTimeout(stopGreet, 700);
}
