import { z } from 'zod';

const isoDatetime = z.string();

export const journalResponseSchema = z.object({
  revision: z.number().optional(),
  id: z.string(),
  title: z.string(),
  content_json: z.record(z.string(), z.unknown()).optional().default(() => ({ type: 'doc', content: [] })),
  content_text: z.string().optional().default(''),
  tags: z.array(z.string()),
  rumination_index: z.number().nullable().optional(),
  created_at: isoDatetime,
  updated_at: isoDatetime,
});

export type JournalResponse = z.infer<typeof journalResponseSchema>;

export const journalListResponseSchema = z.object({
  items: z.array(journalResponseSchema),
  next_cursor: z.string().nullable().optional(),
});

export type JournalListResponse = z.infer<typeof journalListResponseSchema>;

export const messageResponseSchema = z.object({
  message: z.string(),
});

export type MessageResponse = z.infer<typeof messageResponseSchema>;

export const chatSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  message_count: z.number(),
  linked_entry_id: z.string().nullable().optional(),
  context_type: z.string().nullable().optional(),
  source_title: z.string().nullable().optional(),
  source_quote: z.string().nullable().optional(),
  source_date: z.string().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type ChatSummaryResponse = z.infer<typeof chatSummarySchema>;

export const chatListResponseSchema = z.object({
  items: z.array(chatSummarySchema),
  total: z.number(),
  page: z.number(),
  page_size: z.number(),
  total_pages: z.number(),
});

export type ChatListResponse = z.infer<typeof chatListResponseSchema>;

export const chatMessageSchema = z.object({
  role: z.string(),
  content: z.string(),
  created_at: z.string(),
});

export type ChatMessageResponse = z.infer<typeof chatMessageSchema>;

export const chatResponseSchema = z.object({
  id: z.string(),
  title: z.string(),
  messages: z.array(chatMessageSchema),
  message_count: z.number(),
  linked_entry_id: z.string().nullable().optional(),
  context_type: z.string().nullable().optional(),
  source_title: z.string().nullable().optional(),
  source_quote: z.string().nullable().optional(),
  source_date: z.string().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type ChatResponse = z.infer<typeof chatResponseSchema>;

export const tagResponseSchema = z.object({
  name: z.string(),
  usage_count: z.number(),
  color: z.string().nullable().optional(),
});

export type TagResponse = z.infer<typeof tagResponseSchema>;

export const tagListResponseSchema = z.object({
  tags: z.array(tagResponseSchema),
  total: z.number(),
});

export type TagListResponse = z.infer<typeof tagListResponseSchema>;

export const importItemResultSchema = z.object({
  filename: z.string(),
  status: z.enum(['created', 'skipped_duplicate', 'skipped_empty', 'failed']),
  title: z.string().optional().default(''),
  created_at: z.string().nullable().optional(),
  date_source: z.string().nullable().optional(),
  warnings: z.array(z.string()).optional().default([]),
  error: z.string().nullable().optional(),
});

export const importResponseSchema = z.object({
  dry_run: z.boolean(),
  detected_sources: z.array(z.string()),
  total_files: z.number(),
  created_count: z.number(),
  skipped_duplicate_count: z.number(),
  skipped_empty_count: z.number(),
  failed_count: z.number(),
  items: z.array(importItemResultSchema),
});

export type ImportResponse = z.infer<typeof importResponseSchema>;
