"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { CheckboxField } from "@/components/ui/checkbox";
import { DividedList } from "@/components/ui/divided-list";
import { Field } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";
import { Text } from "@/components/ui/text";
import { FileArchive, FileText, Upload, X, FolderOpen } from "@/components/icons";
import { useEmailStore } from "@/stores/email-store";
import { useAuthStore } from "@/stores/auth-store";
import { isJobActive, useMailTransferStore, type ImportRequest } from "@/stores/mail-transfer-store";
import { checkpointKey, readCheckpoint } from "@/lib/mail-import/checkpoints";
import { hasFolders, sniffFormat, type ImportFormat, type SkipReason } from "@/lib/mail-import/sources";
import type { ImportFile, ImportProgress } from "@/lib/mail-import/engine";
import { durationWords, importHours, WORTH_SAYING_HOURS } from "@/lib/mail-import/estimate";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { isOstFile, LOCAL_FILE_UNAVAILABLE, toImportFile } from "@/lib/desktop/local-import";
import type { Mailbox } from "@/lib/jmap/types";
import { cn, formatFileSize, getMailboxPath } from "@/lib/utils";
import { formatClock, serverMegabytes, TransferBar, useFocusOnStage } from "./transfer-progress";
import { startImport } from "./start-import";
import { importLocalContacts, startLocalImport } from "./local-import-job";
import { durationText, LocalImportPanel, ThunderbirdWarning, type LocalPick } from "./local-import-panel";
import { toast } from "@/stores/toast-store";

const ACCEPT = ".eml,.zip,.mbox,.mbx,.pst,.ost,message/rfc822,application/zip,application/mbox";
/** The desktop app doesn't take .ost files: no real one was ever tested (decision 7). */
const ACCEPT_DESKTOP = ".eml,.zip,.mbox,.mbx,.pst,message/rfc822,application/zip,application/mbox";
const TOP = "\u0000top";
const SKIP_ORDER: SkipReason[] = ["too_large", "deleted", "embedded", "unreadable", "contact", "calendar", "other"];

interface Picked {
  file: File;
  format: ImportFormat;
  folders: boolean;
}

function mailboxValue(m: Mailbox): string {
  return m.id;
}

export function MailImportDialog({ request }: { request: ImportRequest }) {
  const t = useTranslations("mail_import");
  const tLocal = useTranslations("desktopImport");
  const locale = useLocale();
  const id = useId();
  const visible = useMailTransferStore((s) => s.visible);
  const job = useMailTransferStore((s) => s.job);
  const close = useMailTransferStore((s) => s.close);
  const hide = useMailTransferStore((s) => s.hide);
  const cancelJob = useMailTransferStore((s) => s.cancelJob);
  const mailboxes = useEmailStore((s) => s.mailboxes);
  const client = useAuthStore((s) => s.client);
  const activeAccountId = useAuthStore((s) => s.activeAccountId);
  const fileInput = useRef<HTMLInputElement>(null);
  const chooseButton = useRef<HTMLButtonElement>(null);

  const targets = useMemo(
    () => mailboxes
      .filter((m) => m.myRights?.mayAddItems !== false)
      .map((m) => ({
        mailbox: m,
        label: (m.isShared && m.accountName ? `${m.accountName} › ` : "") + getMailboxPath(m, mailboxes),
      }))
      .sort((a, b) => Number(!!a.mailbox.isShared) - Number(!!b.mailbox.isShared) || a.label.localeCompare(b.label)),
    [mailboxes],
  );
  const initialTarget = request.mailboxId && targets.some((x) => x.mailbox.id === request.mailboxId)
    ? request.mailboxId
    : targets.find((x) => x.mailbox.role === "inbox" && !x.mailbox.isShared)?.mailbox.id ?? targets[0]?.mailbox.id ?? TOP;

  const [picked, setPicked] = useState<Picked[]>([]);
  // What the desktop app's search brought: its files are in the checkpoint check through this list too.
  const [local, setLocal] = useState<LocalPick | null>(null);
  const [skipSeen, setSkipSeen] = useState(true);
  const [listing, setListing] = useState(false);
  const [ostChosen, setOstChosen] = useState<string[]>([]);
  const [lockHeld, setLockHeld] = useState(false);
  const inDesktopApp = !!getDesktopBridge()?.localImport;
  const localFiles = useMemo(() => (local?.files ?? []).map(toImportFile), [local]);
  const [target, setTarget] = useState<string>(initialTarget);
  const [keepFolders, setKeepFolders] = useState(true);
  const [resume, setResume] = useState(true);
  const [resumable, setResumable] = useState(0);
  const [checking, setChecking] = useState(false);

  const anyFolders = picked.some((p) => p.folders) || localFiles.length > 0;
  const targetMailbox = targets.find((x) => x.mailbox.id === target)?.mailbox;
  const accountId = targetMailbox?.accountId || client?.getAccountId() || "";
  const targetId = target === TOP ? null : targetMailbox ? targetMailbox.originalId || targetMailbox.id : null;
  const effectiveKeep = anyFolders && keepFolders;

  // Opened from Settings, the mail view may not have loaded the folders yet.
  useEffect(() => {
    if (client && mailboxes.length === 0) void useEmailStore.getState().fetchMailboxes(client).catch(() => {});
  }, [client, mailboxes.length]);

  // Keep the choice valid when the folders arrive or the files change.
  useEffect(() => {
    const valid = target === TOP ? anyFolders : targets.some((x) => x.mailbox.id === target);
    if (!valid && target !== initialTarget) setTarget(initialTarget);
  }, [targets, target, anyFolders, initialTarget]);

  // An earlier import of the same file into the same place that stopped part way.
  useEffect(() => {
    let current = true;
    const all = [...picked.map((p) => p.file), ...localFiles.map((f) => f.file)];
    if (all.length === 0 || !accountId) { setResumable(0); setChecking(false); return; }
    // Import waits for this: starting before it knows would throw the checkpoint away.
    setChecking(true);
    void Promise.all(all.map((file) => readCheckpoint(checkpointKey({
      scope: activeAccountId ?? "default", accountId, target: targetId, keepFolders: effectiveKeep, file,
    })))).then((found) => {
      if (!current) return;
      setResumable(found.reduce((n, c) => n + (c?.done ?? 0) + (c?.ahead?.length ?? 0), 0));
      setChecking(false);
    }, () => { if (current) setChecking(false); });
    return () => { current = false; };
  }, [picked, localFiles, accountId, targetId, effectiveKeep, activeAccountId]);

  const addFiles = async (list: FileList | null) => {
    let files = Array.from(list ?? []);
    if (inDesktopApp) {
      const ost = await Promise.all(files.map((file) => isOstFile(file)));
      setOstChosen(files.filter((_, i) => ost[i]).map((file) => file.name));
      files = files.filter((_, i) => !ost[i]);
    }
    const next = await Promise.all(files.map(async (file) => {
      const format = await sniffFormat(file);
      return { file, format, folders: await hasFolders(file, format) };
    }));
    setPicked((prev) => [...prev, ...next.filter((n) => !prev.some((p) => p.file.name === n.file.name && p.file.size === n.file.size))]);
  };

  const formatName = (format: ImportFormat) => t(`format_${format}`);
  const progress = job?.kind === "import" ? job.progress : null;
  const active = isJobActive(job);
  const stageButton = useRef<HTMLButtonElement>(null);
  useFocusOnStage(stageButton, progress ? (active ? "running" : "ended") : "setup");

  const onStart = () => {
    if ((picked.length === 0 && !local) || !accountId) return;
    if (target === TOP && !effectiveKeep) return;
    if (local) {
      if (local.contacts.length > 0) {
        void importLocalContacts(local.contacts).then((count) => {
          if (count > 0) toast.success(tLocal("contacts_added", { count }));
        }).catch(() => toast.warning(tLocal("contacts_failed")));
      }
      const files: ImportFile[] = [...localFiles, ...picked.map((p) => ({ file: p.file, format: p.format }))];
      if (files.length === 0) { close(); return; }
      setLockHeld(false);
      void startLocalImport({
        jobId: local.jobId,
        files,
        handPicked: picked.map((p) => p.file.name),
        accountId,
        targetMailboxId: targetId,
        keepFolders: effectiveKeep,
        resume: resume && resumable > 0,
        dedupe: skipSeen,
      }).then((started) => setLockHeld(!started));
      return;
    }
    startImport({
      files: picked.map((p) => ({ file: p.file, format: p.format })),
      accountId,
      targetMailboxId: targetId,
      keepFolders: effectiveKeep,
      resume: resume && resumable > 0,
    });
  };

  const onClose = () => (active ? hide() : close());
  // Left without starting: the shell gives up the files the user confirmed, and their paths.
  const leaveSetup = () => {
    if (local) void getDesktopBridge()?.localImport?.release(local.jobId).catch(() => {});
    close();
  };

  if (!visible) return null;

  if (progress) {
    return (
      <Dialog
        isOpen
        onClose={onClose}
        size="full-on-phone"
        preventOutsideClose
        title={progressTitle(t, progress)}
        testId="mail-import-dialog"
        footer={active ? (
          <>
            <Button ref={stageButton} variant="outline" onClick={hide}>{t("background")}</Button>
            <Button variant="destructive" onClick={() => cancelJob()} aria-describedby={`${id}-status`}>{t("cancel_import")}</Button>
          </>
        ) : (
          <Button ref={stageButton} onClick={() => close()}>{t("close")}</Button>
        )}
      >
        <ProgressBody progress={progress} t={t} tLocal={tLocal} locale={locale} statusId={`${id}-status`} />
      </Dialog>
    );
  }

  const canStart = (picked.length > 0 || !!local) && !listing && !!accountId && !checking && !(target === TOP && !effectiveKeep);
  const localBytes = localFiles.reduce((n, f) => n + f.file.size, 0);
  const localHours = importHours({ bytes: localBytes, messages: local?.files.reduce((n, f) => n + (f.entrySizes?.length ?? 0), 0) ?? 0 });

  return (
    <Dialog
      isOpen
      onClose={leaveSetup}
      size="full-on-phone"
      title={t("title")}
      description={inDesktopApp ? tLocal("description") : t("description")}
      testId="mail-import-dialog"
      initialFocus={chooseButton}
      footer={(
        <>
          <Button variant="outline" onClick={leaveSetup}>{t("cancel")}</Button>
          <Button onClick={onStart} disabled={!canStart} data-testid="mail-import-start">{t("start")}</Button>
        </>
      )}
    >
      <div className="mt-4 space-y-5">
        {lockHeld && <Text as="p" role="status" tone="bad" data-testid="local-import-busy">{t("error_busy")}</Text>}
        {inDesktopApp && !local && (
          <LocalImportPanel
            onListing={setListing}
            onPick={(pick) => {
              setLocal(pick);
              // Thunderbird's Inbox and Sent belong in the account's own, so the top level fits.
              if (pick.files.length > 0) setTarget(TOP);
            }}
          />
        )}
        {local && (
          <div className="space-y-3" data-testid="local-import-picked">
            {local.files.length > 0 && (
              <DividedList>
                <li className="flex items-center gap-3 px-3 py-2">
                <FolderOpen className="xs-ic" data-tone="muted" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <Text as="span" weight="medium" truncate className="block">{tLocal("picked", { count: local.files.length })}</Text>
                  <Text as="span" size="xs" tone="muted" className="block">{formatFileSize(localBytes)}</Text>
                </span>
                <IconButton
                  label={tLocal("remove_picked")}
                  onClick={() => {
                    void getDesktopBridge()?.localImport?.release(local.jobId).catch(() => {});
                    setLocal(null);
                  }}
                >
                  <X aria-hidden="true" />
                </IconButton>
                </li>
              </DividedList>
            )}
            {local.contacts.length > 0 && <p>{tLocal("contacts_picked", { count: local.contacts.length })}</p>}
            {local.refused.length > 0 && <Text as="p" tone="muted">{tLocal("files_refused", { names: local.refused.join(", ") })}</Text>}
            {local.thunderbirdRunning && <ThunderbirdWarning t={tLocal} />}
            {localHours >= WORTH_SAYING_HOURS && (
              <p data-testid="local-import-estimate">
                {tLocal("estimate", { size: formatFileSize(localBytes), time: durationText(tLocal, durationWords(localHours)) })}
              </p>
            )}
            <CheckboxField label={tLocal("skip_seen")} checked={skipSeen} onCheckedChange={(on) => setSkipSeen(on === true)} data-testid="local-import-skip-seen" />
          </div>
        )}
        <div className={cn("space-y-5", listing && "hidden")}>
        <div>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept={inDesktopApp ? ACCEPT_DESKTOP : ACCEPT}
            className="hidden"
            tabIndex={-1}
            aria-hidden="true"
            data-testid="mail-import-file"
            onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }}
          />
          <Button ref={chooseButton} variant="outline" onClick={() => fileInput.current?.click()}>
            <Upload className="me-2" aria-hidden="true" />
            {t("choose_files")}
          </Button>
          {ostChosen.length > 0 && (
            <Text as="p" tone="muted" className="mt-2" data-testid="local-import-ost-chosen">
              {tLocal("ost_refused", { names: ostChosen.join(", ") })}
            </Text>
          )}
          {picked.length > 0 && (
            <DividedList className="mt-3" aria-label={t("chosen_files")}>
              {picked.map((p, i) => (
                <li key={`${p.file.name}:${p.file.size}`} className="flex items-center gap-3 px-3 py-2">
                  {p.format === "eml" ? <FileText className="xs-ic" data-tone="muted" aria-hidden="true" /> : <FileArchive className="xs-ic" data-tone="muted" aria-hidden="true" />}
                  <span className="min-w-0 flex-1">
                    <Text as="span" weight="medium" truncate className="block">{p.file.name}</Text>
                    <Text as="span" size="xs" tone="muted" className="block">{formatName(p.format)} · {formatFileSize(p.file.size)}</Text>
                  </span>
                  <IconButton
                    label={t("remove_file", { name: p.file.name })}
                    onClick={() => setPicked((prev) => prev.filter((_, j) => j !== i))}
                  >
                    <X aria-hidden="true" />
                  </IconButton>
                </li>
              ))}
            </DividedList>
          )}
        </div>

        <Field label={t("target_label")}>
          <NativeSelect
            id={`${id}-target`}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            data-testid="mail-import-target"
          >
            {anyFolders && <option value={TOP}>{t("target_top")}</option>}
            {targets.map((x) => <option key={x.mailbox.id} value={mailboxValue(x.mailbox)}>{x.label}</option>)}
          </NativeSelect>
        </Field>

        {anyFolders && (
          <CheckboxField
            label={t("keep_folders")}
            description={<>{t("keep_folders_hint")}{target === TOP && <> {t("keep_folders_top_hint")}</>}</>}
            checked={keepFolders}
            onCheckedChange={(next) => {
              const on = next === true;
              setKeepFolders(on);
              if (!on && target === TOP) setTarget(initialTarget === TOP ? targets[0]?.mailbox.id ?? TOP : initialTarget);
            }}
          />
        )}

        {resumable > 0 && (
          <CheckboxField label={t("resume", { count: resumable })} checked={resume} onCheckedChange={(on) => setResume(on === true)} />
        )}

        {(picked.some((p) => p.format === "pst") || local?.files.some((f) => f.kind === "pst")) && <Text as="p" size="xs" tone="muted">{t("pst_note")}</Text>}
        <Text as="p" size="xs" tone="muted">{t("quota_note")}</Text>
        </div>
      </div>
    </Dialog>
  );
}

type T = ReturnType<typeof useTranslations>;

const PST_ERRORS = ["encrypted", "not_pst", "unreadable", "worker"];
const IMPORT_ERRORS = ["over_quota", "forbidden", "failures", "network", "busy"];

/** Why an import stopped, in words; anything else as the server or browser said it. */
function errorText(t: T, tLocal: T, error: string): string {
  if (error === LOCAL_FILE_UNAVAILABLE) return tLocal("file_unavailable");
  const pst = /^pst:(\w+):/.exec(error)?.[1];
  if (pst && PST_ERRORS.includes(pst)) return t(`pst_error_${pst}`);
  const own = /^import:(\w+)$/.exec(error)?.[1];
  if (own && IMPORT_ERRORS.includes(own)) return t(`error_${own}`);
  return error;
}

function progressTitle(t: T, p: ImportProgress): string {
  if (p.phase === "done") return t("done_title");
  if (p.phase === "cancelled") return t("cancelled_title");
  if (p.phase === "failed") return t("failed_title");
  return t("running_title");
}

function ProgressBody({ progress: p, t, tLocal, locale, statusId }: { progress: ImportProgress; t: T; tLocal: T; locale: string; statusId: string }) {
  const running = p.phase === "running" || p.phase === "paused";
  const skipped = SKIP_ORDER.filter((r) => (p.skipped[r] ?? 0) > 0);
  // Only the desktop app imports what can take days, and says so: browsers stay as they were.
  const hoursLeft = running && p.totalBytes && getDesktopBridge()
    ? importHours({ bytes: p.totalBytes * (1 - p.fraction) }, p.quota)
    : 0;
  let status: string;
  if (p.phase === "paused" && p.pausedUntil) {
    const time = formatClock(p.pausedUntil, locale);
    status = p.quota?.files && p.quota.bytes
      ? t("paused", { time, files: p.quota.files, size: serverMegabytes(p.quota.bytes) })
      : t("paused_generic", { time });
  } else if (running) {
    status = p.fileName ? t("reading_file", { name: p.fileName }) : t("running_title");
  } else {
    status = t("summary_imported", { count: p.imported });
  }
  return (
    <div className="mt-4 space-y-4">
      {running && <TransferBar fraction={p.fraction} label={t("progress_label")} paused={p.phase === "paused"} />}
      <Text as="p" numeric data-testid="mail-import-count">
        {running ? t("status_imported", { count: p.imported }) : null}
      </Text>
      <Text as="p" id={statusId} role="status" aria-live="polite" tone="muted" data-testid="mail-import-status">
        {status}
      </Text>
      {hoursLeft >= WORTH_SAYING_HOURS && (
        <Text as="p" tone="muted" data-testid="local-import-time-left">
          {tLocal("time_left", { time: durationText(tLocal, durationWords(hoursLeft)) })}
        </Text>
      )}
      {!running && (
        <div className="space-y-3">
          {p.foldersCreated > 0 && <p>{t("summary_folders", { count: p.foldersCreated })}</p>}
          {skipped.length > 0 && (
            <div>
              <Text as="p" weight="medium">{t("summary_skipped")}</Text>
              <Text as="div" tone="muted">
                <ul className="mt-1 list-disc ps-5">
                  {skipped.map((r) => <li key={r}>{t(`skip_${r}`, { count: p.skipped[r] ?? 0 })}</li>)}
                </ul>
              </Text>
            </div>
          )}
          {(p.skipped.duplicate ?? 0) > 0 && <Text as="p" tone="muted" data-testid="local-import-duplicates">{tLocal("skip_duplicate", { count: p.skipped.duplicate ?? 0 })}</Text>}
          {p.failed > 0 && (
            <div>
              <Text as="p" tone="bad" weight="medium">{t("summary_failed", { count: p.failed })}</Text>
              <Text as="div" tone="muted">
                <ul className="mt-1 list-disc ps-5">
                  {p.failures.map((f, i) => (
                    <li key={i} className="break-words">{f.label || t("untitled")}: {f.reason === "invalid" ? t("failure_invalid") : f.reason === LOCAL_FILE_UNAVAILABLE ? tLocal("file_unavailable") : f.reason}</li>
                  ))}
                </ul>
              </Text>
            </div>
          )}
          {p.phase === "cancelled" && <Text as="p" tone="muted">{t("cancelled_hint")}</Text>}
          {p.phase === "done" && (p.retryable ?? 0) > 0 && <Text as="p" tone="muted">{t("retry_hint")}</Text>}
          {p.phase === "failed" && p.error && <Text as="p" tone="bad" className="break-words">{errorText(t, tLocal, p.error)}</Text>}
        </div>
      )}
    </div>
  );
}
