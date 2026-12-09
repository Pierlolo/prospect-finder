export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      prospect_records: {
        Row: {
          amount_planned: number | null
          amount_sold: number | null
          appointment_at: string | null
          client: boolean
          client_at: string | null
          contact_name: string
          contact_phone: string
          created_at: string
          done: boolean
          done_at: string | null
          favorite: boolean
          favorite_at: string | null
          key: string
          last_contact_at: string | null
          next_follow_up_at: string | null
          notes: string
          owner: string | null
          prospect: Json
          reminder_sent_for: string | null
          sms_sent_at: string | null
          status: string | null
          updated_at: string
        }
        Insert: {
          amount_planned?: number | null
          amount_sold?: number | null
          appointment_at?: string | null
          client?: boolean
          client_at?: string | null
          contact_name?: string
          contact_phone?: string
          created_at?: string
          done?: boolean
          done_at?: string | null
          favorite?: boolean
          favorite_at?: string | null
          key: string
          last_contact_at?: string | null
          next_follow_up_at?: string | null
          notes?: string
          owner?: string | null
          prospect: Json
          reminder_sent_for?: string | null
          sms_sent_at?: string | null
          status?: string | null
          updated_at?: string
        }
        Update: {
          amount_planned?: number | null
          amount_sold?: number | null
          appointment_at?: string | null
          client?: boolean
          client_at?: string | null
          contact_name?: string
          contact_phone?: string
          created_at?: string
          done?: boolean
          done_at?: string | null
          favorite?: boolean
          favorite_at?: string | null
          key?: string
          last_contact_at?: string | null
          next_follow_up_at?: string | null
          notes?: string
          owner?: string | null
          prospect?: Json
          reminder_sent_for?: string | null
          sms_sent_at?: string | null
          status?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      prospect_records_backup_20261014: {
        Row: {
          amount_planned: number | null
          amount_sold: number | null
          appointment_at: string | null
          client: boolean | null
          client_at: string | null
          contact_name: string | null
          contact_phone: string | null
          created_at: string | null
          done: boolean | null
          done_at: string | null
          favorite: boolean | null
          favorite_at: string | null
          key: string | null
          last_contact_at: string | null
          next_follow_up_at: string | null
          notes: string | null
          owner: string | null
          prospect: Json | null
          reminder_sent_for: string | null
          sms_sent_at: string | null
          status: string | null
          updated_at: string | null
        }
        Insert: {
          amount_planned?: number | null
          amount_sold?: number | null
          appointment_at?: string | null
          client?: boolean | null
          client_at?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string | null
          done?: boolean | null
          done_at?: string | null
          favorite?: boolean | null
          favorite_at?: string | null
          key?: string | null
          last_contact_at?: string | null
          next_follow_up_at?: string | null
          notes?: string | null
          owner?: string | null
          prospect?: Json | null
          reminder_sent_for?: string | null
          sms_sent_at?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          amount_planned?: number | null
          amount_sold?: number | null
          appointment_at?: string | null
          client?: boolean | null
          client_at?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string | null
          done?: boolean | null
          done_at?: string | null
          favorite?: boolean | null
          favorite_at?: string | null
          key?: string | null
          last_contact_at?: string | null
          next_follow_up_at?: string | null
          notes?: string | null
          owner?: string | null
          prospect?: Json | null
          reminder_sent_for?: string | null
          sms_sent_at?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          label: string | null
          last_seen_at: string
          p256dh: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          label?: string | null
          last_seen_at?: string
          p256dh: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          label?: string | null
          last_seen_at?: string
          p256dh?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
