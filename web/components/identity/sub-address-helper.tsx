'use client';

import { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react';
import { popoverShift } from '@/lib/popover-shift';
import { useTranslations } from 'next-intl';
import { Plus, Tag, X } from '@/components/icons';
import { IconButton } from '@/components/ui/icon-button';
import { PopoverPanel } from '@/components/ui/popover';
import { Text } from '@/components/ui/text';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useIdentityStore } from '@/stores/identity-store';
import { useSettingsStore } from '@/stores/settings-store';
import {
  generateSubAddress,
  extractDomain,
  suggestTagsForDomain,
  getTagValidationError,
  MAX_TAG_LENGTH,
} from '@/lib/sub-addressing';

interface SubAddressHelperProps {
  baseEmail: string;
  recipientEmails: string[];
  onSelectTag: (tag: string) => void;
  disabled?: boolean;
  /** Opened from elsewhere (the composer's From list) instead of its own button. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** No button of its own: the host opens it. */
  hideTrigger?: boolean;
}

export function SubAddressHelper({
  baseEmail,
  recipientEmails,
  onSelectTag,
  disabled = false,
  open,
  onOpenChange,
  hideTrigger = false,
}: SubAddressHelperProps) {
  const t = useTranslations('identities.sub_address');
  const tCommon = useTranslations('common');
  const [ownOpen, setOwnOpen] = useState(false);
  const isOpen = open ?? ownOpen;
  const setIsOpen = (next: boolean) => {
    if (open === undefined) setOwnOpen(next);
    onOpenChange?.(next);
  };
  const [tag, setTag] = useState('');
  const [error, setError] = useState<string | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const { subAddress, addRecentTag, addTagSuggestion } = useIdentityStore();
  const subAddressDelimiter = useSettingsStore((state) => state.subAddressDelimiter);

  // Get suggestions based on recipient (memoized for performance)
  const suggestions = useMemo(() => {
    return recipientEmails
      .map(extractDomain)
      .filter(Boolean)
      .flatMap((domain) => suggestTagsForDomain(domain!))
      .filter((tag, index, self) => self.indexOf(tag) === index)
      .slice(0, 5);
  }, [recipientEmails]);

  // Generate preview
  const preview = tag ? generateSubAddress(baseEmail, tag, subAddressDelimiter) : baseEmail;

  // Close popover when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      // Its own document: in the desktop app a dialog has a window of its own.
      const doc = popoverRef.current?.ownerDocument ?? document;
      doc.addEventListener('mousedown', handleClickOutside);
      return () => doc.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isOpen]);

  // Anchored to its button, it would run off the left of a phone's screen.
  useLayoutEffect(() => {
    const el = popoverRef.current;
    if (!isOpen || !el) return;
    const shift = popoverShift(el.getBoundingClientRect(), { left: 0, right: window.innerWidth });
    el.style.translate = shift !== 0 ? `${shift}px` : '';
  }, [isOpen]);

  const handleTagChange = (value: string) => {
    setTag(value);
    const errorCode = getTagValidationError(value);

    // Translate error code to localized message
    let errorMessage: string | null = null;
    if (errorCode === 'EMPTY') {
      errorMessage = t('validation.empty');
    } else if (errorCode === 'TOO_LONG') {
      errorMessage = t('validation.too_long', { max: MAX_TAG_LENGTH });
    } else if (errorCode === 'INVALID_CHARS') {
      errorMessage = t('validation.invalid_chars');
    }

    setError(errorMessage);
  };

  const handleSelectTag = (selectedTag: string) => {
    const errorCode = getTagValidationError(selectedTag);
    if (errorCode) {
      // Translate error code to localized message
      let errorMessage: string | null = null;
      if (errorCode === 'EMPTY') {
        errorMessage = t('validation.empty');
      } else if (errorCode === 'TOO_LONG') {
        errorMessage = t('validation.too_long', { max: MAX_TAG_LENGTH });
      } else if (errorCode === 'INVALID_CHARS') {
        errorMessage = t('validation.invalid_chars');
      }
      setError(errorMessage);
      return;
    }

    // Add to recent tags and suggestions
    addRecentTag(selectedTag);
    const domain = recipientEmails.map(extractDomain).find(Boolean);
    if (domain) {
      addTagSuggestion(domain, selectedTag);
    }

    onSelectTag(selectedTag);
    setIsOpen(false);
    setTag('');
    setError(null);
  };

  const handleUseAddress = () => {
    if (!tag) return;
    handleSelectTag(tag);
  };

  return (
    <div className="relative">
      {/* Trigger Button */}
      {!hideTrigger && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setIsOpen(!isOpen)}
          disabled={disabled}
          title={t('button_tooltip')}
          className="h-8 px-2"
        >
          <Plus className="w-4 h-4 me-1" />
          <Tag className="w-4 h-4" />
        </Button>
      )}

      {/* Popover */}
      {isOpen && (
        <PopoverPanel
          ref={popoverRef}
          data-state="open"
          aria-label={t('popover_title')}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setIsOpen(false);
            }
          }}
          className="absolute top-full end-0 mt-1 z-50 w-80 max-w-[calc(100vw-1rem)] p-4"
        >
          {/* Header */}
          <div className="flex items-center justify-between mb-3">
            <Text as="h3" size="sm" weight="semibold" tone="default">
              {t('popover_title')}
            </Text>
            <IconButton label={tCommon('close')} tone="muted" onClick={() => setIsOpen(false)}>
              <X className="xs-ic" aria-hidden />
            </IconButton>
          </div>

          {/* Tag Input */}
          <div className="mb-3">
            <Input
              type="text"
              value={tag}
              onChange={(e) => handleTagChange(e.target.value)}
              placeholder={t('tag_input_placeholder')}
              aria-invalid={error ? true : undefined}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter' && tag && !error) {
                  e.preventDefault();
                  handleUseAddress();
                }
              }}
            />
            {error && (
              <Text as="p" size="xs" tone="bad" className="mt-1">{error}</Text>
            )}
          </div>

          {/* Preview */}
          <Card ground="sunken" className="xs-text mb-3 p-2" data-size="sm">
            <Text as="div" size="xs" tone="muted" className="mb-1">
              {t('preview_label')}
            </Text>
            <Text as="div" tone="default" className="xs-text-mono break-all">
              {preview}
            </Text>
          </Card>

          {/* Recent Tags */}
          {subAddress.recentTags.length > 0 && (
            <div className="mb-3">
              <Text as="div" size="xs" tone="muted" className="mb-2">
                {t('recent_tags')}
              </Text>
              <div className="flex flex-wrap gap-1">
                {subAddress.recentTags.slice(0, 5).map((recentTag) => (
                  <Button
                    key={recentTag}
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => handleSelectTag(recentTag)}
                  >
                    {recentTag}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {/* Suggested Tags */}
          {suggestions.length > 0 && (
            <div className="mb-3">
              <Text as="div" size="xs" tone="muted" className="mb-2">
                {t('suggested_tags')}
              </Text>
              <div className="flex flex-wrap gap-1">
                {suggestions.map((suggestion) => (
                  <Button
                    key={suggestion}
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleSelectTag(suggestion)}
                  >
                    {suggestion}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {/* Help Text */}
          <Text as="div" size="xs" tone="muted" className="mb-3">
            {t('help_text', { delimiter: subAddressDelimiter })}
          </Text>

          {/* Use Address Button */}
          <Button
            onClick={handleUseAddress}
            disabled={!tag || !!error}
            className="w-full"
            size="sm"
          >
            {t('use_address')}
          </Button>
        </PopoverPanel>
      )}
    </div>
  );
}
