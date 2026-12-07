"use client";

import { useTranslations } from "next-intl";
import { Users, Pencil, Trash2, UserMinus, Mail, MoreVertical, Printer } from "@/components/icons";
import { ContextMenu, ContextMenuItem, ContextMenuSeparator } from "@/components/ui/context-menu";
import { useContextMenu } from "@/hooks/use-context-menu";
import { Avatar, AvatarFace } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { ListRow } from "@/components/ui/list-row";
import { Text } from "@/components/ui/text";
import { ToolbarButton } from "@/components/ui/toolbar";
import { cn } from "@/lib/utils";
import type { ContactCard } from "@/lib/jmap/types";
import { getContactDisplayName, getContactPrimaryEmail } from "@/stores/contact-store";

interface ContactGroupDetailProps {
  group: ContactCard;
  members: ContactCard[];
  onEdit: () => void;
  onDelete: () => void;
  onRemoveMember: (memberId: string) => void;
  onSelectMember: (id: string) => void;
  /** Compose an email to every member with the recipients placed in `field`. */
  onComposeGroup?: (field: "to" | "cc" | "bcc") => void;
  /** Print the group and its members. */
  onPrint?: () => void;
  isMobile?: boolean;
  className?: string;
}

export function ContactGroupDetail({
  group,
  members,
  onEdit,
  onDelete,
  onRemoveMember,
  onSelectMember,
  onComposeGroup,
  onPrint,
  isMobile,
  className,
}: ContactGroupDetailProps) {
  const t = useTranslations("contacts");
  const tCommon = useTranslations("common");
  const groupName = getContactDisplayName(group);
  // Delete sits in a ⋮, as on a contact's page (R6).
  const menu = useContextMenu<null>();
  const hasEmailMembers = members.some((m) => getContactPrimaryEmail(m).trim());

  return (
    <div className={cn("flex flex-col h-full overflow-y-auto", className)}>
      <div data-window-top-row="" className={cn("border-b", isMobile ? "px-4 py-4" : "px-6 py-6")}>
        <div className={cn("flex gap-4", isMobile ? "flex-col" : "items-start justify-between")}>
          <div className="flex items-center gap-4">
            {/* The group's mark in the library avatar, sized as a contact's avatar on its page. */}
            <AvatarFace size={isMobile ? "md" : "lg"} glyph={<Users className="xs-ic" data-size="lg" aria-hidden="true" />} />
            <div>
              <h2 className="xs-heading" data-level={isMobile ? "3" : "2"}>{groupName}</h2>
              <Text as="p" size="sm" tone="muted">
                {t("groups.member_count", { count: members.length })}
              </Text>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="xs" onClick={onEdit} className="gap-1.5 touch-manipulation">
              <Pencil />
              {t("groups.edit")}
            </Button>
            <ToolbarButton
              label={t("detail.more_actions")}
              aria-haspopup="menu"
              aria-expanded={menu.contextMenu.isOpen}
              active={menu.contextMenu.isOpen}
              onClick={(e) => menu.openContextMenuFrom(e.currentTarget, null, "end")}
              className="touch-manipulation"
            >
              <MoreVertical />
            </ToolbarButton>
            <ContextMenu ref={menu.menuRef} isOpen={menu.contextMenu.isOpen} position={menu.contextMenu.position} onClose={menu.closeContextMenu}>
              <ContextMenuItem icon={Pencil} label={t("groups.edit")} onClick={() => { menu.closeContextMenu(); onEdit(); }} />
              {onPrint && <ContextMenuItem icon={Printer} label={tCommon("print")} onClick={() => { menu.closeContextMenu(); onPrint(); }} />}
              <ContextMenuSeparator />
              <ContextMenuItem icon={Trash2} label={t("groups.delete")} destructive onClick={() => { menu.closeContextMenu(); onDelete(); }} />
            </ContextMenu>
          </div>
        </div>
        {onComposeGroup && hasEmailMembers && (
          <div className="flex flex-wrap items-center gap-2 mt-4">
            <Mail className="xs-ic" data-size="sm" data-tone="muted" aria-hidden />
            <Text size="sm" tone="muted">{t("groups.send_email")}</Text>
            <div className="inline-flex gap-1">
              {(["to", "cc", "bcc"] as const).map((field) => (
                <Button
                  key={field}
                  variant="outline"
                  size="xs"
                  onClick={() => onComposeGroup(field)}
                  className="touch-manipulation"
                >
                  {t(`groups.send_email_${field}`)}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="px-6 py-4">
        <Text as="h3" size="sm" weight="medium" tone="muted" className="mb-3">
          {t("groups.members_label")}
        </Text>
        {members.length === 0 ? (
          <Text as="p" size="sm" tone="muted" className="py-4 text-center">
            {t("groups.no_members")}
          </Text>
        ) : (
          <div className="space-y-1">
            {members.map((member) => {
              const mName = getContactDisplayName(member);
              const mEmail = getContactPrimaryEmail(member);
              return (
                <div key={member.id} className="flex items-center gap-1">
                  {/* The member opens from a library row (a button); Remove sits beside it, not inside. */}
                  <ListRow
                    className="flex-1 min-w-0"
                    onClick={() => onSelectMember(member.id)}
                    dot={false}
                    leading={<Avatar name={mName} email={mEmail} size="sm" />}
                    from={mName}
                    snippet={mEmail || undefined}
                  />
                  {/* Always shown: this list is where members are managed (#pim-18). */}
                  <IconButton
                    label={t("groups.remove_member", { name: mName })}
                    tone="muted"
                    onClick={() => onRemoveMember(member.id)}
                  >
                    <UserMinus />
                  </IconButton>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
