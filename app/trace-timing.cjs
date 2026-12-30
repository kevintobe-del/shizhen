// 保留本次页面加载的资源计时条目，避免播放器加载前默认的 250 条已用完。
window.performance.setResourceTimingBufferSize(1500)
