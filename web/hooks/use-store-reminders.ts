"use client";

import { useEffect, useRef } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { remind, reminderSoundOn, reminderTitleAlert, reminderToastDuration } from '@/hooks/use-calendar-alerts';
import { getPathPrefix } from '@/lib/browser-navigation';
import { onAcknowledged } from '@/lib/calendar-reminders/channel';
import { claimKey, firedWithoutStore, noteStoreFired } from '@/lib/calendar-reminders/claims';
import { createReminderRunner } from '@/lib/calendar-reminders/runner';
import { reminderTimeZone, setReminderPoke, useMissedReminders, useReminderSource } from '@/lib/calendar-reminders/state';
import { closeSystemReminders, showSystemReminder } from '@/lib/calendar-reminders/system-notification';
import { isAppLockedNow } from '@/lib/app-lock/state';
import { goInApp } from '@/lib/plugin-sandbox/page-navigation';
import { contentHiddenFor } from '@/lib/notifications/content-hidden';
import { dismissReminders, missedBody, type ReminderLabels } from '@/lib/calendar-reminders/actions';
import { playNotificationSound } from '@/lib/notification-sound';
import { offlineActive } from '@/lib/offline/availability';
import { visibleAccounts, useOfflineStore } from '@/lib/offline/state';
import { addStoreEventListener } from '@/lib/offline/store-events';
import { calendarHooks } from '@/lib/plugin-hooks';
import type { CalendarAlertView } from '@/lib/plugin-types';
import { isPopoutWindow } from '@/lib/popout/window-role';
import { getStore } from '@/lib/store/client/api';
import type { MissedBatch, ReminderAlert } from '@/lib/store/reminders/ledger';
import { useAuthStore } from '@/stores/auth-store';
import { useEmailStore } from '@/stores/email-store';
import { usePolicyStore } from '@/stores/policy-store';
import { useSettingsStore } from '@/stores/settings-store';
import { useToastStore } from '@/stores/toast-store';

/** Under the store's LEASE_MS, with room for a hidden tab's slow timers. */
const LOAN_RENEW_MS = 60_000;

function viewOf(alert: ReminderAlert): CalendarAlertView {
  const triggerTime = new Date(alert.fireTimeMs).toISOString();
  return alert.kind === 'task'
    ? { id: alert.alertId, taskId: alert.baseEventId, taskTitle: alert.title, triggerTime }
    : { id: alert.alertId, eventId: alert.baseEventId, eventTitle: alert.title, triggerTime };
}

function acknowledgeView(alert: ReminderAlert) {
  return alert.kind === 'task'
    ? { alertId: alert.alertId, taskId: alert.baseEventId }
    : { alertId: alert.alertId, eventId: alert.baseEventId };
}

/**
 * Reminders from the local store: on time with no network. For accounts without a store
 * useCalendarAlerts carries on as before.
 */
export function useStoreReminders(): void {
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const t = useTranslations('desktopReminders');
  const tAlert = useTranslations('calendar.notifications');
  const locale = useLocale();
  const addToast = useToastStore((s) => s.addToast);
  const removeToast = useToastStore((s) => s.removeToast);
  const enabledKey = useOfflineStore((s) => s.enabled.join('\n'));

  const labels: ReminderLabels = {
    generic: t('generic_title'),
    untitled: tAlert('alert_title'),
    when: (alert) => {
      const minutes = alert.startMs === null ? 0 : Math.round((alert.startMs - Date.now()) / 60_000);
      const time = alert.kind === 'task'
        ? tAlert('task_due')
        : minutes <= 0 ? tAlert('alert_now') : tAlert('alert_in_minutes', { count: minutes });
      return alert.calendarName ? `${time} · ${alert.calendarName}` : time;
    },
    missedTitle: (count) => t('missed_title', { count }),
    missedMore: (count) => t('missed_more', { count }),
  };
  const labelsRef = useRef(labels);
  labelsRef.current = labels;
  const calendarUrl = `${getPathPrefix(locale)}/${locale}/calendar`;
  const calendarUrlRef = useRef(calendarUrl);
  calendarUrlRef.current = calendarUrl;
  const runnerRef = useRef<ReturnType<typeof createReminderRunner> | null>(null);

  useEffect(() => {
    if (!signedIn || isPopoutWindow()) return;
    const toastsByKey = new Map<string, string>();
    const loans = new Set<ReturnType<typeof setInterval>>();

    const inAppReminder = (account: string, alert: ReminderAlert) => {
      const current = labelsRef.current;
      const id = addToast({
        type: 'info',
        title: alert.title || current.untitled,
        message: current.when(alert),
        duration: reminderToastDuration(),
        onClick: () => {
          goInApp('/calendar', calendarUrlRef.current);
        },
        onDismiss: () => {
          toastsByKey.delete(alert.key);
          void calendarHooks.onCalendarAlertAcknowledge.emit(acknowledgeView(alert));
          dismissReminders(account, [alert.key]);
        },
      });
      toastsByKey.set(alert.key, id);
    };

    const showReminder = async (account: string, alert: ReminderAlert) => {
      const settings = useSettingsStore.getState();
      const sound = reminderSoundOn(settings.calendarNotificationSound);
      if (sound) playNotificationSound(settings.notificationSoundChoice);
      reminderTitleAlert(tAlert('title_alert', { title: alert.title || labelsRef.current.untitled }));
      inAppReminder(account, alert);
      void showSystemReminder({
        key: alert.key,
        title: alert.title || labelsRef.current.untitled,
        body: labelsRef.current.when(alert),
        silent: !sound,
        hidden: contentHiddenFor(account) ? { title: labelsRef.current.generic } : undefined,
      }, calendarUrlRef.current);
    };

    const showMissed = async (account: string) => {
      if (isAppLockedNow()) return;
      const timeZone = reminderTimeZone(useSettingsStore.getState().timeZone);
      const taken = await getStore().area<MissedBatch | null>(account, 'reminders.takeMissed', { timeZone });
      if (!taken) return;
      // What the path without a store already rang, before the store took over, was seen.
      const rung = taken.alerts.filter((alert) => firedWithoutStore(claimKey(account, alert.uid, alert.alertId, alert.fireTimeMs)));
      if (rung.length > 0) await getStore().area(account, 'reminders.dismiss', { keys: rung.map((alert) => alert.key) });
      const batch: MissedBatch = { batch: taken.batch, alerts: taken.alerts.filter((alert) => !rung.includes(alert)) };
      if (batch.alerts.length === 0) return;
      const current = labelsRef.current;
      const keys = batch.alerts.map((alert) => alert.key);
      let opened = false;
      const body = missedBody(batch.alerts, current);
      const id = addToast({
        type: 'info',
        title: current.missedTitle(batch.alerts.length),
        message: body,
        duration: 0,
        action: {
          label: t('missed_show'),
          onClick: () => {
            opened = true;
            useMissedReminders.getState().show(account, batch.alerts);
          },
        },
        onDismiss: () => {
          for (const key of keys) toastsByKey.delete(key);
          if (!opened) dismissReminders(account, keys);
        },
      });
      for (const key of keys) toastsByKey.set(key, id);
      keepOnLoan(account, batch.batch, id, keys);
      void showSystemReminder({
        key: `missed:${batch.batch}`,
        title: current.missedTitle(batch.alerts.length),
        body,
        silent: true,
        hidden: contentHiddenFor(account) ? { title: current.missedTitle(batch.alerts.length) } : undefined,
      }, calendarUrlRef.current);
    };

    // Stays with this window while it's on screen here. A reload loses the toast, the
    // renewals stop, and the store hands the summary out again.
    const keepOnLoan = (account: string, batch: number, toastId: string, keys: string[]) => {
      const onScreen = () => useToastStore.getState().toasts.some((toast) => toast.id === toastId)
        || useMissedReminders.getState().alerts.some((alert) => keys.includes(alert.key));
      const loan = setInterval(() => {
        if (!onScreen()) {
          clearInterval(loan);
          loans.delete(loan);
          return;
        }
        void getStore().area(account, 'reminders.renewMissed', { batch }).catch(() => {});
      }, LOAN_RENEW_MS);
      loans.add(loan);
    };

    const runner = createReminderRunner({
      accounts: () => visibleAccounts().filter((account) => offlineActive(account)),
      store: () => getStore(),
      params: () => {
        const settings = useSettingsStore.getState();
        return {
          timeZone: reminderTimeZone(settings.timeZone),
          tasks: settings.enableCalendarTasks,
          muted: !settings.calendarNotificationsEnabled || !usePolicyStore.getState().isFeatureEnabled('calendarEnabled'),
        };
      },
      // Only this account's client has a stream the page can see. For the others, look.
      needsPolling: (account) => !(account === useAuthStore.getState().activeAccountId && useEmailStore.getState().isPushConnected),
      hidden: () => document.visibilityState === 'hidden',
      offline: () => navigator.onLine === false,
      onDue: (account, alerts) => {
        for (const alert of alerts) {
          // The other path may have got there first, at a handover.
          if (!noteStoreFired(claimKey(account, alert.uid, alert.alertId, alert.fireTimeMs), alert.fireTimeMs)) continue;
          remind(viewOf(alert), () => {
            void showReminder(account, alert).catch((error) => {
              console.error('Failed to show a reminder:', error);
            });
          });
        }
      },
      onMissed: showMissed,
      onSource: (account, driven) => useReminderSource.getState().setDriven(account, driven),
    });
    runnerRef.current = runner;
    setReminderPoke(() => runner.poke());
    runner.start();

    const stopEvents = addStoreEventListener((event) => {
      if (event.type === 'synced') runner.synced(event.account);
      else if (event.type === 'changed' && event.collections.some((name) => name === 'CalendarEvent' || name === 'Calendar')) runner.poke();
    });
    const onOnline = () => runner.wake();
    const onVisible = () => {
      if (document.visibilityState === 'visible') runner.poke();
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    const stopAcks = onAcknowledged((keys) => {
      for (const key of keys) {
        const id = toastsByKey.get(key);
        if (id) removeToast(id);
        toastsByKey.delete(key);
      }
      void closeSystemReminders(keys);
    });

    return () => {
      runner.stop();
      for (const loan of loans) clearInterval(loan);
      runnerRef.current = null;
      setReminderPoke(null);
      stopEvents();
      stopAcks();
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // Labels go through a ref: a language change mustn't restart the check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);

  // An account just turned on or off.
  useEffect(() => {
    runnerRef.current?.poke();
  }, [enabledKey]);
}
