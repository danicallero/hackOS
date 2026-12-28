import type { FormSection, TemplateField } from "./schemas.js";

/** Applications domain (H11-H15, H27, H56; state machine docs/product/rules.md §3, expirer §5.2). */

export interface ApplicationRow {
  id: number;
  event_key: string;
  name: string;
  template: TemplateField[];
  sections: FormSection[];
  current_form_version: number;
  active_decision_wave: number;
  last_decision_wave: number;
  description: string | null;
  open_at: Date | null;
  close_at: Date | null;
  capacity: number | null;
  confirmation_window_hours: number;
  ask_shirt_size: boolean;
  ask_food_intolerances: boolean;
  /** H11 */
  waitlist_enabled: boolean;
  created_at: Date;
}

export interface ResponseRow {
  id: number;
  user_id: number;
  application_id: number;
  application_form_version_id: number | string;
  status: string;
  responses: Record<string, unknown>;
  staff_notes: string | null;
  confirmation_token_id: number | null;
  confirmed_at: Date | null;
  declined_at: Date | null;
  decision_sent_at: Date | null;
  decision_wave: number | null;
  rejection_reason: string | null;
  submitted_at: Date | null;
  allow_resubmit_after_close: boolean;
  /** H14 */
  return_on_send: boolean;
  auto_accept_on_resubmit: boolean;
  can_delete_draft?: boolean;
  created_at: Date;
  updated_at: Date;
}
