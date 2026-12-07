"use client";

import { useMemo, useState, useCallback, useRef, type DragEvent } from "react";
import { useTranslations } from "next-intl";
import { BookUser, Building2, User, Users, Plus, Share2, Book, BookPlus, UserPlus, UsersRound, Upload, Tag, Pencil, Trash2, Settings, Mail, Star, MoreVertical } from "@/components/icons";
import { useRouter } from "@/i18n/navigation";
import { ContextMenu, ContextMenuItem, ContextMenuSeparator, ContextMenuSubMenu } from "@/components/ui/context-menu";
import { isContextMenuKey, useContextMenu } from "@/hooks/use-context-menu";
import { useLongPress } from "@/hooks/use-long-press";
import { IconButton } from "@/components/ui/icon-button";
import { SidebarNav, SidebarNavButton, SidebarNavHeader, SidebarNavLabel, SidebarNavRow } from "@/components/ui/sidebar-nav";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import type { ContactCard, AddressBook } from "@/lib/jmap/types";
import { getContactDisplayName, TRUSTED_SENDERS_BOOK_NAME } from "@/stores/contact-store";
import { useAccountStore } from "@/stores/account-store";
import { useCollectionNames } from "@/hooks/use-collection-names";
import { contactKeywordNames } from "@/lib/contacts/keywords";
import { AccountScopeLabel } from "@/components/layout/account-scope-label";

export type ContactCategory = "all" | "directory" | { groupId: string } | { addressBookId: string } | { keyword: string } | "uncategorized";

interface ContactsSidebarProps {
  groups: ContactCard[];
  individuals: ContactCard[];
  addressBooks: AddressBook[];
  activeCategory: ContactCategory;
  onSelectCategory: (category: ContactCategory) => void;
  onCreateGroup: () => void;
  onCreateContact: () => void;
  onCreateAddressBook?: () => void;
  onImport?: () => void;
  onEditGroup?: (groupId: string) => void;
  onDeleteGroup?: (groupId: string) => void;
  onComposeGroup?: (groupId: string, field: "to" | "cc" | "bcc") => void;
  onDropContacts?: (contactIds: string[], addressBook: AddressBook) => void;
  onDropContactsToCategory?: (contactIds: string[], keyword: string) => void;
  onRenameAddressBook?: (addressBook: AddressBook) => void;
  onShareAddressBook?: (addressBook: AddressBook) => void;
  onSetDefaultAddressBook?: (addressBook: AddressBook) => void;
  onCreateContactInBook?: (addressBook: AddressBook) => void;
  onDeleteAddressBook?: (addressBook: AddressBook) => void;
  onRenameKeyword?: (keyword: string) => void;
  /** Take the category off every contact. */
  onDeleteKeyword?: (keyword: string) => void;
  /** Entries in the company directory; the Directory entry shows only when set. */
  directoryCount?: number;
  className?: string;
  /**
   * Pro shell: render one collapsible section per connected local account
   * (active first), each with "My Address Books" / "Shared from X"
   * subsections. Mirrors the calendar sidebar's Pro layout.
   */
  multiAccountMode?: boolean;
}

type AddressBookAccountSplit = {
  owned: AddressBook[];
  sharedGroups: { label: string; books: AddressBook[] }[];
};

function splitAccountBooks(list: AddressBook[]): AddressBookAccountSplit {
  const owned: AddressBook[] = [];
  const sharedBuckets = new Map<string, { label: string; books: AddressBook[] }>();
  for (const book of list) {
    if (book.isShared) {
      const key = book.accountId || book.accountName || book.id;
      const bucket = sharedBuckets.get(key);
      if (bucket) {
        bucket.books.push(book);
      } else {
        sharedBuckets.set(key, { label: book.accountName || key, books: [book] });
      }
    } else {
      owned.push(book);
    }
  }
  return { owned, sharedGroups: Array.from(sharedBuckets.values()) };
}

const COLLAPSED_KEY = "contacts-sidebar-collapsed";

function loadCollapsed(): Record<string, boolean> {
  try {
    const v = localStorage.getItem(COLLAPSED_KEY);
    return v ? JSON.parse(v) : {};
  } catch {
    return {};
  }
}

function saveCollapsed(state: Record<string, boolean>) {
  try {
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify(state));
  } catch { /* ignore */ }
}

/**
 * The app's own "Trusted Senders" book: the senders whose images load, kept
 * and managed in Settings, not a list of people. The sidebar leaves it out.
 */
export function isTrustedSendersBook(book: AddressBook): boolean {
  return !book.isShared && book.name === TRUSTED_SENDERS_BOOK_NAME;
}

export function ContactsSidebar({
  groups,
  individuals,
  addressBooks: allAddressBooks,
  activeCategory,
  onSelectCategory,
  onCreateGroup,
  onCreateContact,
  onCreateAddressBook,
  onImport,
  onEditGroup,
  onDeleteGroup,
  onComposeGroup,
  onDropContacts,
  onDropContactsToCategory,
  onRenameAddressBook,
  onShareAddressBook,
  onSetDefaultAddressBook,
  onCreateContactInBook,
  onDeleteAddressBook,
  onRenameKeyword,
  onDeleteKeyword,
  directoryCount,
  className,
  multiAccountMode,
}: ContactsSidebarProps) {
  const shownName = useCollectionNames();
  const t = useTranslations("contacts");
  const tx = useTranslations("ux_pim_contact");
  const router = useRouter();
  const addressBooks = useMemo(() => allAddressBooks.filter(b => !isTrustedSendersBook(b)), [allAddressBooks]);
  const { contextMenu: groupContextMenu, openContextMenu: openGroupContextMenu, openContextMenuFrom: openGroupMenuFrom, closeContextMenu: closeGroupContextMenu, menuRef: groupMenuRef } = useContextMenu<ContactCard>();
  const { contextMenu: bookContextMenu, openContextMenu: openBookContextMenu, openContextMenuFrom: openBookMenuFrom, closeContextMenu: closeBookContextMenu, menuRef: bookMenuRef } = useContextMenu<AddressBook>();
  const hasBookMenu = !!(onRenameAddressBook || onShareAddressBook || onSetDefaultAddressBook || onCreateContactInBook || onDeleteAddressBook);
  const { contextMenu: keywordContextMenu, openContextMenu: openKeywordContextMenu, openContextMenuFrom: openKeywordMenuFrom, closeContextMenu: closeKeywordContextMenu, menuRef: keywordMenuRef } = useContextMenu<string>();
  const hasKeywordMenu = !!(onRenameKeyword || onDeleteKeyword);
  // Every row with a menu opens it by right-click, its ⋮, long-press and the menu key.
  const bookMenu = (book: AddressBook) => hasBookMenu ? {
    onContextMenu: (e: React.MouseEvent) => openBookContextMenu(e, book),
    onOpenMenu: (anchor: HTMLElement) => openBookMenuFrom(anchor, book, "end"),
    menuLabel: t("row_actions", { name: shownName.addressBook(book) }),
  } : {};

  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(loadCollapsed);
  const newMenu = useContextMenu<null>();

  const toggleSection = useCallback((key: string) => {
    setCollapsed(prev => {
      const next = { ...prev, [key]: !prev[key] };
      saveCollapsed(next);
      return next;
    });
  }, []);

  const sortedGroups = useMemo(() => {
    return [...groups].sort((a, b) =>
      getContactDisplayName(a).localeCompare(getContactDisplayName(b))
    );
  }, [groups]);

  const isAllActive = activeCategory === "all";

  // Group address books: personal vs shared accounts
  const personalBooks = useMemo(() =>
    addressBooks.filter(b => !b.isShared),
  [addressBooks]);

  const sharedBookGroups = useMemo(() => {
    const map = new Map<string, { accountId: string; accountName: string; books: AddressBook[] }>();
    for (const book of addressBooks) {
      if (!book.isShared || !book.accountId) continue;
      const existing = map.get(book.accountId);
      if (existing) {
        existing.books.push(book);
      } else {
        map.set(book.accountId, {
          accountId: book.accountId,
          accountName: book.accountName || book.accountId,
          books: [book],
        });
      }
    }
    return Array.from(map.values());
  }, [addressBooks]);

  // Pro / multi-account grouping: each local account is its own collapsible
  // section with owned / shared sub-buckets.
  const localAccounts = useAccountStore((s) => s.accounts);
  const activeLocalAccountId = useAccountStore((s) => s.activeAccountId);
  const localAccountGroups = useMemo(() => {
    if (!multiAccountMode) return [];
    const byAccount = new Map<string, AddressBook[]>();
    for (const book of addressBooks) {
      const key = book.localAccountId || '__other__';
      const list = byAccount.get(key) ?? [];
      list.push(book);
      byAccount.set(key, list);
    }
    const ordered: { key: string; label: string; split: AddressBookAccountSplit }[] = [];
    if (activeLocalAccountId && byAccount.has(activeLocalAccountId)) {
      const acct = localAccounts.find(a => a.id === activeLocalAccountId);
      ordered.push({
        key: activeLocalAccountId,
        label: acct?.label || acct?.email || acct?.username || activeLocalAccountId,
        split: splitAccountBooks(byAccount.get(activeLocalAccountId)!),
      });
      byAccount.delete(activeLocalAccountId);
    }
    for (const acct of localAccounts) {
      if (!byAccount.has(acct.id)) continue;
      ordered.push({
        key: acct.id,
        label: acct.label || acct.email || acct.username,
        split: splitAccountBooks(byAccount.get(acct.id)!),
      });
      byAccount.delete(acct.id);
    }
    for (const [key, list] of byAccount.entries()) {
      const fallback = key === '__other__'
        ? t('address_books.title')
        : list[0]?.accountName || key;
      ordered.push({ key, label: fallback, split: splitAccountBooks(list) });
    }
    return ordered;
  }, [multiAccountMode, addressBooks, localAccounts, activeLocalAccountId, t]);

  // Count contacts per address book
  const contactCountByBook = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const contact of individuals) {
      if (!contact.addressBookIds) continue;
      for (const bookId of Object.keys(contact.addressBookIds)) {
        if (!contact.addressBookIds[bookId]) continue;
        counts[bookId] = (counts[bookId] || 0) + 1;
      }
    }
    return counts;
  }, [individuals]);

  // Auto-collect keywords from all contacts
  const allKeywords = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const contact of individuals) {
      for (const kw of contactKeywordNames(contact.keywords)) {
        counts[kw] = (counts[kw] || 0) + 1;
      }
    }
    return Object.entries(counts).sort(([a], [b]) => a.localeCompare(b));
  }, [individuals]);

  // Count of contacts without any keywords
  const uncategorizedCount = useMemo(() => {
    return individuals.filter(c => contactKeywordNames(c.keywords).length === 0).length;
  }, [individuals]);

  // Resolve actual group member counts against living contacts
  const memberCountByGroup = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const group of groups) {
      if (!group.members) {
        counts[group.id] = 0;
        continue;
      }
      const memberKeys = Object.keys(group.members).filter(k => group.members![k]);
      const normalizedKeys = memberKeys.map(k => k.startsWith('urn:uuid:') ? k.slice(9) : k);
      counts[group.id] = individuals.filter(c => {
        if (memberKeys.includes(c.id) || normalizedKeys.includes(c.id)) return true;
        if (c.uid) {
          const bareUid = c.uid.startsWith('urn:uuid:') ? c.uid.slice(9) : c.uid;
          return memberKeys.includes(c.uid) || normalizedKeys.includes(bareUid);
        }
        return false;
      }).length;
    }
    return counts;
  }, [groups, individuals]);

  return (
    <div data-surface="surface2" className={cn("xs-pane flex flex-col h-full", className)}>
      {/* Header */}
      {/* Same h-14 box as the mail sidebar's account switcher, so the apps line up. */}
      <div className="px-3 h-14 box-content border-b flex items-center justify-between flex-shrink-0">
        {/* Which account it shows, when there are several: the address, which switches. */}
        <div className="flex min-w-0 flex-col">
          <Text size="md" weight="semibold" truncate>{t("title")}</Text>
          <AccountScopeLabel />
        </div>
        <div className="relative flex-shrink-0">
          <IconButton
            label={t("new")}
            aria-haspopup="menu"
            aria-expanded={newMenu.contextMenu.isOpen}
            onMouseDown={(e) => { if (newMenu.contextMenu.isOpen) e.stopPropagation(); }}
            onClick={(e) => {
              if (newMenu.contextMenu.isOpen) newMenu.closeContextMenu();
              else newMenu.openContextMenuFrom(e.currentTarget, null, "end");
            }}
          >
            <Plus />
          </IconButton>
          <ContextMenu ref={newMenu.menuRef} isOpen={newMenu.contextMenu.isOpen} position={newMenu.contextMenu.position} onClose={newMenu.closeContextMenu}>
            <ContextMenuItem icon={UserPlus} label={t("create_new")} onClick={() => { newMenu.closeContextMenu(); onCreateContact(); }} />
            <ContextMenuItem icon={UsersRound} label={t("groups.create")} onClick={() => { newMenu.closeContextMenu(); onCreateGroup(); }} />
            {onCreateAddressBook && (
              <ContextMenuItem icon={BookPlus} label={tx("new_address_book_menu")} onClick={() => { newMenu.closeContextMenu(); onCreateAddressBook(); }} />
            )}
            {onImport && (
              <>
                <ContextMenuSeparator />
                <ContextMenuItem icon={Upload} label={tx("import_menu")} onClick={() => { newMenu.closeContextMenu(); onImport(); }} />
              </>
            )}
          </ContextMenu>
        </div>
      </div>

      {/* Navigation: the library's side navigation, composed from its parts. */}
      <SidebarNav label={t("title")} className="flex-1 overflow-y-auto py-1">
        {/* All contacts: marked as the other categories are, the drawer opens on it. */}
        <PlaceRow
          isActive={isAllActive}
          icon={<BookUser className="xs-ic" />}
          label={t("tabs.all")}
          count={individuals.length}
          onSelect={() => onSelectCategory("all")}
          className="ps-3"
        />

        {/* Company directory (server principals), read-only */}
        {directoryCount !== undefined && (
          <PlaceRow
            isActive={activeCategory === "directory"}
            icon={<Building2 className="xs-ic" />}
            label={t("directory.title")}
            count={directoryCount > 0 ? directoryCount : undefined}
            onSelect={() => onSelectCategory("directory")}
            className="ps-3"
            buttonProps={{ "data-testid": "contacts-directory-entry" }}
          />
        )}

        {/* Address Books: per-account groups in multi-account Pro mode, else the
            classic "My Address Books" section. */}
        {multiAccountMode && localAccountGroups.length > 0 ? (
          localAccountGroups.map((group) => {
            const sectionKey = `account-${group.key}`;
            const expanded = !collapsed[sectionKey];
            const { owned, sharedGroups } = group.split;
            return (
              <div key={group.key} className="mt-2">
                <SidebarNavHeader
                  label={group.label}
                  expanded={expanded}
                  onToggle={() => toggleSection(sectionKey)}
                  icon={<User className="xs-ic" data-size="xs" aria-hidden="true" />}
                  className="px-1"
                />
                {expanded && (
                  <div className="ps-2">
                    {owned.length > 0 && (
                      <div className="mt-1">
                        <SidebarNavLabel className="px-1">{t("address_books.title")}</SidebarNavLabel>
                        {owned.map((book) => (
                          <AddressBookItem
                            key={book.id}
                            book={book}
                            isActive={typeof activeCategory === "object" && "addressBookId" in activeCategory && activeCategory.addressBookId === book.id}
                            contactCount={contactCountByBook[book.id] || 0}
                            onSelect={() => onSelectCategory({ addressBookId: book.id })}
                            onDropContacts={onDropContacts}
                            {...bookMenu(book)}
                          />
                        ))}
                      </div>
                    )}
                    {sharedGroups.map((sg) => (
                      <div key={`${group.key}-shared-${sg.label}`} className="mt-1">
                        <SidebarNavLabel className="px-1" icon={<Share2 className="xs-ic" data-size="xs" aria-hidden="true" />}>
                          {sg.label}
                        </SidebarNavLabel>
                        {sg.books.map((book) => (
                          <AddressBookItem
                            key={book.id}
                            book={book}
                            isActive={typeof activeCategory === "object" && "addressBookId" in activeCategory && activeCategory.addressBookId === book.id}
                            contactCount={contactCountByBook[book.id] || 0}
                            onSelect={() => onSelectCategory({ addressBookId: book.id })}
                            onDropContacts={onDropContacts}
                            {...bookMenu(book)}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        ) : (
          personalBooks.length > 0 && (
            <div className="mt-2">
              <SidebarNavHeader
                label={t("address_books.title")}
                expanded={!collapsed.addressBooks}
                onToggle={() => toggleSection("addressBooks")}
                className="group px-1"
                actions={
                  <IconButton
                    label={t("address_books.manage")}
                    tone="muted"
                    onClick={(e) => {
                      e.stopPropagation();
                      router.push('/settings/contacts');
                    }}
                    className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
                  >
                    <Settings />
                  </IconButton>
                }
              />
              {!collapsed.addressBooks && personalBooks.map((book) => (
                <AddressBookItem
                  key={book.id}
                  book={book}
                  isActive={typeof activeCategory === "object" && "addressBookId" in activeCategory && activeCategory.addressBookId === book.id}
                  contactCount={contactCountByBook[book.id] || 0}
                  onSelect={() => onSelectCategory({ addressBookId: book.id })}
                  onDropContacts={onDropContacts}
                  {...bookMenu(book)}
                />
              ))}
            </div>
          )
        )}

        {/* Groups section */}
        {sortedGroups.length > 0 && (
          <div className="mt-2">
            <SidebarNavHeader
              label={t("tabs.groups")}
              expanded={!collapsed.groups}
              onToggle={() => toggleSection("groups")}
              className="px-1"
            />

            {!collapsed.groups && sortedGroups.map((group) => {
              const isActive = typeof activeCategory === "object" && "groupId" in activeCategory && activeCategory.groupId === group.id;
              const memberCount = memberCountByGroup[group.id] || 0;

              const groupName = getContactDisplayName(group);
              return (
                <SidebarRow
                  key={group.id}
                  isActive={isActive}
                  icon={<Users className="xs-ic" />}
                  label={groupName}
                  count={memberCount}
                  onSelect={() => onSelectCategory({ groupId: group.id })}
                  onContextMenu={(e) => openGroupContextMenu(e, group)}
                  onOpenMenu={(anchor) => openGroupMenuFrom(anchor, group, "end")}
                  menuLabel={t("row_actions", { name: groupName })}
                />
              );
            })}
          </div>
        )}

        {/* Categories section (from contact keywords) */}
        <div className="mt-2" data-testid="contacts-categories">
          <SidebarNavHeader
            label={t("detail.categories")}
            expanded={!collapsed.categories}
            onToggle={() => toggleSection("categories")}
            className="px-1"
          />

          {!collapsed.categories && (
            <>
              {/* No Category item */}
              <PlaceRow
                isActive={activeCategory === "uncategorized"}
                icon={<Tag className="xs-ic" data-tone="muted" />}
                label={<span className="italic">{t("no_category")}</span>}
                count={uncategorizedCount}
                onSelect={() => onSelectCategory("uncategorized")}
                className="ps-5"
              />
              {allKeywords.map(([keyword, count]) => {
                const isActive = typeof activeCategory === "object" && "keyword" in activeCategory && activeCategory.keyword === keyword;
                return (
                  <CategoryItem
                    key={keyword}
                    keyword={keyword}
                    count={count}
                    isActive={isActive}
                    onSelect={() => onSelectCategory({ keyword })}
                    onDropContacts={onDropContactsToCategory}
                    onContextMenu={hasKeywordMenu ? (e) => openKeywordContextMenu(e, keyword) : undefined}
                    onOpenMenu={hasKeywordMenu ? (anchor) => openKeywordMenuFrom(anchor, keyword, "end") : undefined}
                    menuLabel={t("row_actions", { name: keyword })}
                  />
                );
              })}
            </>
          )}
        </div>

        {/* Shared accounts with address books - only when not already split
            into per-account groups above (multi-account Pro mode). */}
        {!multiAccountMode && sharedBookGroups.map((group) => (
          <div key={group.accountId} className="mt-2">
            <SidebarNavHeader
              label={t("address_books.shared_prefix", { name: group.accountName })}
              expanded={!collapsed[`shared-${group.accountId}`]}
              onToggle={() => toggleSection(`shared-${group.accountId}`)}
              icon={<Share2 className="xs-ic" data-size="xs" aria-hidden="true" />}
              className="group px-1"
              actions={
                <IconButton
                  label={t("address_books.manage")}
                  tone="muted"
                  onClick={(e) => {
                    e.stopPropagation();
                    router.push('/settings/contacts');
                  }}
                  className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
                >
                  <Settings />
                </IconButton>
              }
            />
            {!collapsed[`shared-${group.accountId}`] && group.books.map((book) => (
              <AddressBookItem
                key={book.id}
                book={book}
                isActive={typeof activeCategory === "object" && "addressBookId" in activeCategory && activeCategory.addressBookId === book.id}
                contactCount={contactCountByBook[book.id] || 0}
                onSelect={() => onSelectCategory({ addressBookId: book.id })}
                onDropContacts={onDropContacts}
                {...bookMenu(book)}
              />
            ))}
          </div>
        ))}
      </SidebarNav>

      {/* Address book context menu */}
      {bookContextMenu.data && hasBookMenu && (() => {
        const book = bookContextMenu.data;
        const canCreate = onCreateContactInBook && book.myRights?.mayWrite !== false;
        const canRename = onRenameAddressBook && book.myRights?.mayWrite !== false;
        const canShare = onShareAddressBook && book.myRights?.mayShare && !book.isShared;
        // The default only applies to books the account owns, and re-setting the
        // current default is a no-op, so hide it in both cases.
        const canSetDefault = onSetDefaultAddressBook && !book.isShared && !book.isDefault;
        const canDelete = onDeleteAddressBook && !book.isDefault && !book.isShared && book.myRights?.mayDelete !== false;
        const showSeparator = (canCreate || canRename || canShare || canSetDefault) && canDelete;
        return (
          <ContextMenu
            ref={bookMenuRef}
            isOpen={bookContextMenu.isOpen}
            position={bookContextMenu.position}
            onClose={closeBookContextMenu}
          >
            {canCreate && (
              <ContextMenuItem
                icon={UserPlus}
                label={t("address_books.new_contact_in_book")}
                onClick={() => {
                  closeBookContextMenu();
                  onCreateContactInBook(book);
                }}
              />
            )}
            {canRename && (
              <ContextMenuItem
                icon={Pencil}
                label={t("address_books.rename")}
                onClick={() => {
                  closeBookContextMenu();
                  onRenameAddressBook(book);
                }}
              />
            )}
            {canShare && (
              <ContextMenuItem
                icon={Users}
                label={t("address_books.share")}
                onClick={() => {
                  closeBookContextMenu();
                  onShareAddressBook(book);
                }}
              />
            )}
            {canSetDefault && (
              <ContextMenuItem
                icon={Star}
                label={t("address_books.set_default")}
                onClick={() => {
                  closeBookContextMenu();
                  onSetDefaultAddressBook(book);
                }}
              />
            )}
            {showSeparator && <ContextMenuSeparator />}
            {canDelete && (
              <ContextMenuItem
                icon={Trash2}
                label={t("address_books.delete")}
                onClick={() => {
                  closeBookContextMenu();
                  onDeleteAddressBook(book);
                }}
                destructive
              />
            )}
          </ContextMenu>
        );
      })()}

      {/* Keyword (category) context menu */}
      {keywordContextMenu.data && hasKeywordMenu && (
        <ContextMenu
          ref={keywordMenuRef}
          isOpen={keywordContextMenu.isOpen}
          position={keywordContextMenu.position}
          onClose={closeKeywordContextMenu}
        >
          {onRenameKeyword && (
            <ContextMenuItem
              icon={Pencil}
              label={t("rename_category")}
              onClick={() => {
                const kw = keywordContextMenu.data!;
                closeKeywordContextMenu();
                onRenameKeyword(kw);
              }}
            />
          )}
          {onRenameKeyword && onDeleteKeyword && <ContextMenuSeparator />}
          {onDeleteKeyword && (
            <ContextMenuItem
              icon={Trash2}
              label={t("delete_category")}
              destructive
              onClick={() => {
                const kw = keywordContextMenu.data!;
                closeKeywordContextMenu();
                onDeleteKeyword(kw);
              }}
            />
          )}
        </ContextMenu>
      )}

      {/* Group context menu */}
      {groupContextMenu.data && (
        <ContextMenu
          ref={groupMenuRef}
          isOpen={groupContextMenu.isOpen}
          position={groupContextMenu.position}
          onClose={closeGroupContextMenu}
        >
          <ContextMenuItem
            icon={Pencil}
            label={t("groups.edit")}
            onClick={() => {
              closeGroupContextMenu();
              onEditGroup?.(groupContextMenu.data!.id);
            }}
          />
          {onComposeGroup && (
            <ContextMenuSubMenu icon={Mail} label={t("groups.send_email")}>
              {(["to", "cc", "bcc"] as const).map((field) => (
                <ContextMenuItem
                  key={field}
                  icon={Mail}
                  label={t(`groups.send_email_${field}`)}
                  onClick={() => {
                    const groupId = groupContextMenu.data!.id;
                    closeGroupContextMenu();
                    onComposeGroup(groupId, field);
                  }}
                />
              ))}
            </ContextMenuSubMenu>
          )}
          <ContextMenuSeparator />
          <ContextMenuItem
            icon={Trash2}
            label={t("groups.delete")}
            onClick={() => {
              closeGroupContextMenu();
              onDeleteGroup?.(groupContextMenu.data!.id);
            }}
            destructive
          />
        </ContextMenu>
      )}
    </div>
  );
}

const ROW_STYLE = { paddingBlock: "var(--density-sidebar-py, 4px)" } as const;

interface RowMenuProps {
  /** Right-click: the menu at the pointer. */
  onContextMenu?: (e: React.MouseEvent) => void;
  /** The ⋮, long-press and the menu key: the menu under the element. */
  onOpenMenu?: (anchor: HTMLElement) => void;
  menuLabel?: string;
}

/**
 * A sidebar row: the row itself selects, a ⋮ at its end (shown on hover and
 * focus, always on touch) opens its menu, as do right-click, long-press and
 * Shift+F10 or the Menu key (R6, R7).
 */
function SidebarRow({
  isActive, isDragOver, icon, label, count, extra, onSelect, onContextMenu, onOpenMenu, menuLabel, dropProps, rowProps,
}: RowMenuProps & {
  isActive: boolean;
  isDragOver?: boolean;
  icon: React.ReactNode;
  label: string;
  count: number;
  extra?: React.ReactNode;
  onSelect: () => void;
  dropProps?: React.HTMLAttributes<HTMLDivElement>;
  rowProps?: Record<string, string>;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const longPress = useLongPress(() => {
    if (rowRef.current && onOpenMenu) onOpenMenu(rowRef.current);
  }, !!onOpenMenu);
  return (
    <SidebarNavRow
      ref={rowRef}
      {...rowProps}
      {...dropProps}
      {...(onOpenMenu ? longPress.handlers : {})}
      onContextMenu={onContextMenu}
      current={isActive}
      drop={isDragOver ? "ok" : null}
      // 32px rows, 44px on touch (R1: the library row).
      className="group ps-5 pe-1 select-none"
      style={ROW_STYLE}
    >
      <SidebarNavButton
        onClick={onSelect}
        onKeyDown={(e) => {
          if (onOpenMenu && isContextMenuKey(e)) {
            e.preventDefault();
            onOpenMenu(e.currentTarget);
          }
        }}
        aria-current={isActive ? "true" : undefined}
        className="self-stretch"
      >
        <span className="xs-sidenav-glyph">{icon}</span>
        <span className="xs-sidenav-lbl" title={label}>{label}</span>
        {extra}
        <RowCount count={count} />
      </SidebarNavButton>
      {onOpenMenu && menuLabel && (
        <IconButton
          label={menuLabel}
          aria-haspopup="menu"
          tone="muted"
          onClick={(e) => onOpenMenu(e.currentTarget)}
          className="shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
        >
          <MoreVertical />
        </IconButton>
      )}
    </SidebarNavRow>
  );
}

/** A row's count, in the library's muted count look. */
function RowCount({ count }: { count: number }) {
  return (
    <span className="xs-sidenav-counts">
      <span className="xs-sidenav-count">{count}</span>
    </span>
  );
}

/**
 * A place with no menu of its own (All contacts, the directory, No category):
 * a library row whose one button selects it.
 */
function PlaceRow({
  isActive, icon, label, count, onSelect, className, buttonProps,
}: {
  isActive: boolean;
  icon: React.ReactNode;
  label: React.ReactNode;
  count?: number;
  onSelect: () => void;
  className?: string;
  buttonProps?: Record<string, string>;
}) {
  return (
    <SidebarNavRow current={isActive} className={className} style={ROW_STYLE}>
      <SidebarNavButton onClick={onSelect} aria-current={isActive ? "true" : undefined} className="self-stretch" {...buttonProps}>
        <span className="xs-sidenav-glyph">{icon}</span>
        <span className="xs-sidenav-lbl">{label}</span>
        {count !== undefined && <RowCount count={count} />}
      </SidebarNavButton>
    </SidebarNavRow>
  );
}

function CategoryItem({
  keyword,
  count,
  isActive,
  onSelect,
  onDropContacts,
  onContextMenu,
  onOpenMenu,
  menuLabel,
}: RowMenuProps & {
  keyword: string;
  count: number;
  isActive: boolean;
  onSelect: () => void;
  onDropContacts?: (contactIds: string[], keyword: string) => void;
}) {
  const [isDragOver, setIsDragOver] = useState(false);

  const handleDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes("application/x-contact-ids")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback(() => {
    setIsDragOver(false);
  }, []);

  const handleDrop = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const data = e.dataTransfer.getData("application/x-contact-ids");
    if (!data || !onDropContacts) return;
    try {
      const contactIds = JSON.parse(data) as string[];
      if (contactIds.length > 0) {
        onDropContacts(contactIds, keyword);
      }
    } catch {
      // ignore invalid data
    }
  }, [keyword, onDropContacts]);

  return (
    <SidebarRow
      isActive={isActive}
      isDragOver={isDragOver}
      icon={<Tag className="xs-ic" />}
      label={keyword}
      count={count}
      onSelect={onSelect}
      onContextMenu={onContextMenu}
      onOpenMenu={onOpenMenu}
      menuLabel={menuLabel}
      dropProps={{ onDragOver: handleDragOver, onDragLeave: handleDragLeave, onDrop: handleDrop }}
    />
  );
}

function AddressBookItem({
  book,
  isActive,
  contactCount,
  onSelect,
  onDropContacts,
  onContextMenu,
  onOpenMenu,
  menuLabel,
}: RowMenuProps & {
  book: AddressBook;
  isActive: boolean;
  contactCount: number;
  onSelect: () => void;
  onDropContacts?: (contactIds: string[], addressBook: AddressBook) => void;
}) {
  const shownName = useCollectionNames();
  const [isDragOver, setIsDragOver] = useState(false);

  const handleDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes("application/x-contact-ids")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback(() => {
    setIsDragOver(false);
  }, []);

  const handleDrop = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const data = e.dataTransfer.getData("application/x-contact-ids");
    if (!data || !onDropContacts) return;
    try {
      const contactIds = JSON.parse(data) as string[];
      if (contactIds.length > 0) {
        onDropContacts(contactIds, book);
      }
    } catch {
      // ignore invalid data
    }
  }, [book, onDropContacts]);

  const sharedOut = !book.isShared && Object.keys(book.shareWith || {}).length > 0;
  return (
    <SidebarRow
      isActive={isActive}
      isDragOver={isDragOver}
      icon={<Book className="xs-ic" />}
      label={shownName.addressBook(book)}
      count={contactCount}
      extra={sharedOut ? <Users className="xs-ic" data-size="xs" data-tone="muted" aria-hidden="true" /> : undefined}
      onSelect={onSelect}
      onContextMenu={onContextMenu}
      onOpenMenu={onOpenMenu}
      menuLabel={menuLabel}
      dropProps={{ onDragOver: handleDragOver, onDragLeave: handleDragLeave, onDrop: handleDrop }}
      rowProps={{ "data-testid": "address-book-item", "data-book-name": book.name, "data-account": book.accountName ?? "" }}
    />
  );
}
