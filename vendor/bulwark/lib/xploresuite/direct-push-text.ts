// SPDX-FileCopyrightText: 2026 XploreSuite contributors
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The words of direct Web Push (lib/xploresuite/direct-push.ts): the settings rows and the
 * notifications the service worker shows (public/xs-push-logic.js). Kept here rather than in
 * locales/*\/common.json so the upstream catalogs stay as they are; a language missing here
 * falls back to English. The worker has no locale of its own: the page hands it the strings of
 * the language the user reads (writeWorkerAccount).
 */

export interface DirectPushText {
  /** Settings > Notifications > push: the section's description in direct mode. */
  sectionDescription: string;
  /** Replaces the relay chooser. */
  deliveredBy: string;
  deliveredByDescription: string;
  previewsLabel: string;
  previewsDescription: string;
  /** The organisation's device policy "Push without sender and subject" is on. */
  previewsLocked: string;
  /** Registered devices list: instead of the relay's view of a device. */
  deviceRegistered: string;
  /** Lite build on a server that advertises no VAPID key. */
  serverUnsupported: string;
  // The worker's notifications. {count} and {account} are filled in there.
  newMessage: string;
  newMessages: string;
  newMail: string;
  noSubject: string;
  moreOne: string;
  moreMany: string;
  calendarReminder: string;
  pushOn: string;
}

const EN: DirectPushText = {
  sectionDescription: 'Get system notifications for new mail while this site is closed. Your mail server sends them through your browser\'s push service, encrypted end to end: the push service cannot read them.',
  deliveredBy: 'Notifications are sent by your mail server',
  deliveredByDescription: 'No push relay is involved. Your browser\'s push service carries them but cannot read them.',
  previewsLabel: 'Show sender and subject in notifications',
  previewsDescription: 'Off: a notification only says "New message", and the mail server leaves sender and subject out of it altogether.',
  previewsLocked: 'Your organisation keeps sender and subject out of notifications.',
  deviceRegistered: 'Registered with your mail server',
  serverUnsupported: 'Your mail server does not offer browser notifications.',
  newMessage: 'New message',
  newMessages: '{count} new messages',
  newMail: 'New mail',
  noSubject: '(no subject)',
  moreOne: '+1 more message',
  moreMany: '+{count} more messages',
  calendarReminder: 'Calendar reminder',
  pushOn: 'Notifications are on',
};

const DE: DirectPushText = {
  sectionDescription: 'Systembenachrichtigungen für neue E-Mails, auch wenn diese Seite geschlossen ist. Ihr Mailserver sendet sie über den Push-Dienst Ihres Browsers, Ende-zu-Ende-verschlüsselt: Der Push-Dienst kann sie nicht lesen.',
  deliveredBy: 'Benachrichtigungen kommen von Ihrem Mailserver',
  deliveredByDescription: 'Es ist kein Push-Relay beteiligt. Der Push-Dienst Ihres Browsers stellt sie zu, kann sie aber nicht lesen.',
  previewsLabel: 'Absender und Betreff in Benachrichtigungen zeigen',
  previewsDescription: 'Aus: Eine Benachrichtigung sagt nur „Neue Nachricht“, und der Mailserver lässt Absender und Betreff ganz weg.',
  previewsLocked: 'Ihre Organisation hält Absender und Betreff aus Benachrichtigungen heraus.',
  deviceRegistered: 'Bei Ihrem Mailserver registriert',
  serverUnsupported: 'Ihr Mailserver bietet keine Browser-Benachrichtigungen an.',
  newMessage: 'Neue Nachricht',
  newMessages: '{count} neue Nachrichten',
  newMail: 'Neue E-Mail',
  noSubject: '(kein Betreff)',
  moreOne: '+1 weitere Nachricht',
  moreMany: '+{count} weitere Nachrichten',
  calendarReminder: 'Kalendererinnerung',
  pushOn: 'Benachrichtigungen sind an',
};

const FR: DirectPushText = {
  sectionDescription: 'Recevez des notifications système pour les nouveaux messages même lorsque ce site est fermé. Votre serveur de messagerie les envoie via le service push de votre navigateur, chiffrées de bout en bout : le service push ne peut pas les lire.',
  deliveredBy: 'Les notifications sont envoyées par votre serveur de messagerie',
  deliveredByDescription: 'Aucun relais push n\'intervient. Le service push de votre navigateur les transmet sans pouvoir les lire.',
  previewsLabel: 'Afficher l\'expéditeur et l\'objet dans les notifications',
  previewsDescription: 'Désactivé : une notification indique seulement « Nouveau message », et le serveur n\'y met ni l\'expéditeur ni l\'objet.',
  previewsLocked: 'Votre organisation exclut l\'expéditeur et l\'objet des notifications.',
  deviceRegistered: 'Enregistré auprès de votre serveur de messagerie',
  serverUnsupported: 'Votre serveur de messagerie ne propose pas de notifications de navigateur.',
  newMessage: 'Nouveau message',
  newMessages: '{count} nouveaux messages',
  newMail: 'Nouveau courrier',
  noSubject: '(sans objet)',
  moreOne: '+1 autre message',
  moreMany: '+{count} autres messages',
  calendarReminder: 'Rappel d\'agenda',
  pushOn: 'Les notifications sont activées',
};

const ES: DirectPushText = {
  sectionDescription: 'Recibe notificaciones del sistema para el correo nuevo aunque este sitio esté cerrado. Tu servidor de correo las envía a través del servicio push de tu navegador, cifradas de extremo a extremo: el servicio push no puede leerlas.',
  deliveredBy: 'Las notificaciones las envía tu servidor de correo',
  deliveredByDescription: 'No interviene ningún relé push. El servicio push de tu navegador las entrega, pero no puede leerlas.',
  previewsLabel: 'Mostrar remitente y asunto en las notificaciones',
  previewsDescription: 'Desactivado: la notificación solo dice «Mensaje nuevo» y el servidor no incluye ni remitente ni asunto.',
  previewsLocked: 'Tu organización no muestra remitente ni asunto en las notificaciones.',
  deviceRegistered: 'Registrado en tu servidor de correo',
  serverUnsupported: 'Tu servidor de correo no ofrece notificaciones del navegador.',
  newMessage: 'Mensaje nuevo',
  newMessages: '{count} mensajes nuevos',
  newMail: 'Correo nuevo',
  noSubject: '(sin asunto)',
  moreOne: '+1 mensaje más',
  moreMany: '+{count} mensajes más',
  calendarReminder: 'Recordatorio del calendario',
  pushOn: 'Las notificaciones están activadas',
};

const BY_LANGUAGE: Record<string, DirectPushText> = { en: EN, de: DE, fr: FR, es: ES };

/** The strings for a locale such as `de` or `de-AT`; English for any other. */
export function directPushText(locale: string | null | undefined): DirectPushText {
  const language = (locale ?? '').toLowerCase().split(/[-_]/)[0];
  return BY_LANGUAGE[language] ?? EN;
}
