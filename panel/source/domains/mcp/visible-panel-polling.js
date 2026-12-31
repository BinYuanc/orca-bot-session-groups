let bridgePollTick = 0;
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshBridgeInfo();
});
setInterval(() => {
  if (document.hidden || !view) return;
  bridgePollTick++;
  if (settingsMode === 'bridge' || bridgeInfo?.enabled || bridgePollTick % 10 === 0) refreshBridgeInfo();
}, 3000);
