"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { CurrentPinField, NewPinFields, newPinReady } from "@/components/app-lock/pin-fields";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useConfig } from "@/hooks/use-config";
import {
  addPasskey,
  changeAppLockPin,
  disableAppLock,
  enableAppLock,
  hasPasskey,
  lockEverywhere,
  removePasskey,
  setAppLockTimeout,
} from "@/lib/app-lock/controller";
import { passkeysPossible } from "@/lib/app-lock/passkey";
import { DEFAULT_TIMEOUT_MINUTES, readAppLockFile, TIMEOUT_CHOICES } from "@/lib/app-lock/state";
import { IS_LITE } from "@/lib/lite";
import { toast } from "@/stores/toast-store";
import { KeyProtectionNotes } from "@/components/offline/key-protection-notes";
import { SettingItem, SettingsSection, ToggleSwitch } from "./settings-section";

type Pending = "enable" | "disable" | "change" | "passkey" | null;

function useLockFacts() {
  const [, refresh] = useState(0);
  const update = useCallback(() => refresh((n) => n + 1), []);
  const file = readAppLockFile();
  return { on: file.on, minutes: file.timeoutMinutes ?? DEFAULT_TIMEOUT_MINUTES, update };
}

/** The app lock's section on the General page: it has to exist on any server. */
export function AppLockSettings() {
  const t = useTranslations("appLock");
  const tKey = useTranslations("keyProtection");
  const tGeneral = useTranslations("uxs_general");
  const { appName } = useConfig();
  const { on, minutes, update } = useLockFacts();
  const [pending, setPending] = useState<Pending>(null);
  const [pin, setPin] = useState("");
  const [repeat, setRepeat] = useState("");
  const [current, setCurrent] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [passkey, setPasskey] = useState(false);

  const refreshMethods = useCallback(() => {
    void hasPasskey().then(setPasskey).catch(() => {});
  }, []);
  useEffect(refreshMethods, [refreshMethods, on]);

  const close = () => {
    setPending(null);
    setPin("");
    setRepeat("");
    setCurrent("");
    setError(null);
    setBusy(false);
  };

  const describeFailure = (failure: unknown): string => {
    const name = (failure as Error)?.name;
    if (name === "WrongPinError") return t("wrong_pin");
    if (name === "PinBlockedError") return t("blocked_later");
    if (name === "PasskeyNoPrfError") return t("passkey_no_prf");
    if (name === "ObviousPinError") return t("pin_obvious");
    return t("save_failed");
  };

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      close();
      update();
      refreshMethods();
    } catch (failure) {
      setBusy(false);
      setError(describeFailure(failure));
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (pending === "enable" && newPinReady(pin, repeat)) void run(() => enableAppLock(pin));
    if (pending === "change" && current && newPinReady(pin, repeat)) {
      void run(async () => {
        const { reenroll } = await changeAppLockPin(current, pin);
        if (reenroll) toast.info(tKey("reenroll_note"), { duration: 0 });
      });
    }
    if (pending === "disable" && current) void run(() => disableAppLock(current));
    if (pending === "passkey" && current) {
      void run(async () => {
        await addPasskey(current, appName);
        toast.success(t("passkey_added"));
      });
    }
  };

  if (IS_LITE) return null;

  const asksNew = pending === "enable" || pending === "change";
  const asksCurrent = pending === "disable" || pending === "change" || pending === "passkey";
  const ready = (!asksNew || newPinReady(pin, repeat)) && (!asksCurrent || current.length > 0);
  const titles: Record<Exclude<Pending, null>, string> = {
    enable: t("set_pin_title"),
    change: t("change_pin_title"),
    disable: t("disable_title"),
    passkey: t("passkey_add_title"),
  };

  return (
    <SettingsSection id="app-lock" title={t("section_title")} description={t("section_desc")}>
      <SettingItem label={t("enable_label")} description={t("enable_desc")}>
        <ToggleSwitch checked={on} onChange={(next) => setPending(next ? "enable" : "disable")} testId="app-lock-switch" />
      </SettingItem>
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none text-foreground">{tGeneral("app_lock_protects_toggle")}</summary>
        <p className="mt-1" data-testid="app-lock-protects">{t("protects_desc")}</p>
      </details>
      <KeyProtectionNotes />

      {on && (
        <>
          <SettingItem label={t("timeout_label")} description={t("timeout_desc")}>
            <select
              data-testid="app-lock-timeout"
              className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
              value={minutes}
              onChange={(event) => {
                setAppLockTimeout(Number(event.target.value));
                update();
              }}
            >
              {[...new Set<number>([...TIMEOUT_CHOICES, minutes])].sort((a, b) => a - b).map((choice) => (
                <option key={choice} value={choice}>
                  {choice >= 60 && choice % 60 === 0 ? tGeneral("app_lock_timeout_hours", { count: choice / 60 }) : t("timeout_option", { count: choice })}
                </option>
              ))}
            </select>
          </SettingItem>

          <SettingItem label={t("lock_now")} description={t("lock_now_desc")}>
            <Button variant="outline" size="sm" className="text-xs h-7" onClick={lockEverywhere} data-testid="app-lock-now">{t("lock_now")}</Button>
          </SettingItem>

          <SettingItem label={t("pin_label")} description={t("pin_recovery")}>
            <Button variant="outline" size="sm" className="text-xs h-7" onClick={() => setPending("change")}>{t("change_pin")}</Button>
          </SettingItem>

          {passkeysPossible() && (
            <SettingItem label={t("passkey_label")} description={t("passkey_desc")}>
              {passkey ? (
                <Button variant="outline" size="sm" className="text-xs h-7" onClick={() => void removePasskey().then(refreshMethods)}>{t("passkey_remove")}</Button>
              ) : (
                <Button variant="outline" size="sm" className="text-xs h-7" onClick={() => setPending("passkey")} data-testid="app-lock-add-passkey">{t("passkey_add")}</Button>
              )}
            </SettingItem>
          )}

        </>
      )}

      <Dialog
        isOpen={pending !== null}
        onClose={close}
        title={pending ? titles[pending] : ""}
        description={pending === "disable" ? t("disable_body") : pending === "enable" ? t("enable_body") : undefined}
        onSubmit={submit}
        dirty={pin.length > 0 || current.length > 0}
        testId="app-lock-dialog"
        footer={(
          <>
            <Button type="button" variant="outline" onClick={close}>{t("cancel")}</Button>
            <Button type="submit" disabled={busy || !ready} data-testid="app-lock-dialog-save">
              {pending === "disable" ? t("disable_confirm") : t("save")}
            </Button>
          </>
        )}
      >
        <div className="space-y-3">
          {asksCurrent && <CurrentPinField value={current} onChange={setCurrent} error={error} />}
          {asksNew && <NewPinFields pin={pin} repeat={repeat} onPin={setPin} onRepeat={setRepeat} />}
          {!asksCurrent && error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
      </Dialog>
    </SettingsSection>
  );
}
