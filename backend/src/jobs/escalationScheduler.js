const { getEnvConfig } = require('../config/env');
const { evaluateEscalations } = require('../services/escalationService');

let timerHandle = null;
let isRunning = false;

async function runEscalationCycle() {
  if (isRunning) {
    return null;
  }
  isRunning = true;
  try {
    return await evaluateEscalations();
  } catch (err) {
    if (process.env.NODE_ENV !== 'test') {
      // eslint-disable-next-line no-console
      console.error('[SignalOps Escalation Scheduler] Error during cycle:', err);
    }
    return null;
  } finally {
    isRunning = false;
  }
}

function startEscalationScheduler() {
  const config = getEnvConfig();
  if (!config.enableEscalationScheduler || timerHandle) {
    return;
  }

  timerHandle = setInterval(() => {
    void runEscalationCycle();
  }, config.escalationCheckIntervalMs);

  if (typeof timerHandle.unref === 'function') {
    timerHandle.unref();
  }
}

function stopEscalationScheduler() {
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
}

module.exports = {
  startEscalationScheduler,
  stopEscalationScheduler,
  runEscalationCycle
};
