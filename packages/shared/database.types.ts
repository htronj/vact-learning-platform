export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  api: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      admin_topics: {
        Row: {
          description: string | null;
          id: string;
          importance_score: number;
          name: string;
          parent_id: string | null;
          sort_order: number;
          status: string | null;
          subject_id: string;
        };
        ComputedFields: never;
        Insert: {
          description?: string | null;
          id?: string | null;
          importance_score?: number | null;
          name?: string | null;
          parent_id?: string | null;
          sort_order?: number | null;
          status?: string | null;
          subject_id?: string | null;
        };
        Update: {
          description?: string | null;
          id?: string | null;
          importance_score?: number | null;
          name?: string | null;
          parent_id?: string | null;
          sort_order?: number | null;
          status?: string | null;
          subject_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'topics_parent_same_subject_fkey';
            columns: ['subject_id', 'parent_id'];
            isOneToOne: false;
            referencedRelation: 'admin_topics';
            referencedColumns: ['subject_id', 'id'];
          },
          {
            foreignKeyName: 'topics_parent_same_subject_fkey';
            columns: ['subject_id', 'parent_id'];
            isOneToOne: false;
            referencedRelation: 'topics';
            referencedColumns: ['subject_id', 'id'];
          },
          {
            foreignKeyName: 'topics_subject_id_fkey';
            columns: ['subject_id'];
            isOneToOne: false;
            referencedRelation: 'subjects';
            referencedColumns: ['id'];
          },
        ];
      };
      authoring_lessons: {
        Row: {
          content: string | null;
          created_at: string;
          created_by: string;
          id: string;
          lesson_type: string | null;
          sort_order: number;
          status: string;
          title: string;
          topic_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          content?: string | null;
          created_at?: string | null;
          created_by?: string | null;
          id?: string | null;
          lesson_type?: string | null;
          sort_order?: number | null;
          status?: string | null;
          title?: string | null;
          topic_id?: string | null;
          updated_at?: string | null;
        };
        Update: {
          content?: string | null;
          created_at?: string | null;
          created_by?: string | null;
          id?: string | null;
          lesson_type?: string | null;
          sort_order?: number | null;
          status?: string | null;
          title?: string | null;
          topic_id?: string | null;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'lessons_topic_id_fkey';
            columns: ['topic_id'];
            isOneToOne: false;
            referencedRelation: 'admin_topics';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lessons_topic_id_fkey';
            columns: ['topic_id'];
            isOneToOne: false;
            referencedRelation: 'topics';
            referencedColumns: ['id'];
          },
        ];
      };
      lesson_progress: {
        Row: {
          completed_at: string | null;
          lesson_id: string;
          progress_percent: number;
          status: string;
          topic_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'lesson_progress_lesson_id_fkey';
            columns: ['lesson_id'];
            isOneToOne: false;
            referencedRelation: 'authoring_lessons';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lesson_progress_lesson_id_fkey';
            columns: ['lesson_id'];
            isOneToOne: false;
            referencedRelation: 'lessons';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lessons_topic_id_fkey';
            columns: ['topic_id'];
            isOneToOne: false;
            referencedRelation: 'admin_topics';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lessons_topic_id_fkey';
            columns: ['topic_id'];
            isOneToOne: false;
            referencedRelation: 'topics';
            referencedColumns: ['id'];
          },
        ];
      };
      lessons: {
        Row: {
          content: string | null;
          id: string;
          lesson_type: string | null;
          sort_order: number;
          title: string;
          topic_id: string;
        };
        ComputedFields: never;
        Insert: {
          content?: string | null;
          id?: string | null;
          lesson_type?: string | null;
          sort_order?: number | null;
          title?: string | null;
          topic_id?: string | null;
        };
        Update: {
          content?: string | null;
          id?: string | null;
          lesson_type?: string | null;
          sort_order?: number | null;
          title?: string | null;
          topic_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'lessons_topic_id_fkey';
            columns: ['topic_id'];
            isOneToOne: false;
            referencedRelation: 'admin_topics';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lessons_topic_id_fkey';
            columns: ['topic_id'];
            isOneToOne: false;
            referencedRelation: 'topics';
            referencedColumns: ['id'];
          },
        ];
      };
      preview_examples: {
        Row: {
          id: number;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          id?: number | null;
          title?: string | null;
        };
        Update: {
          id?: number | null;
          title?: string | null;
        };
        Relationships: [];
      };
      subjects: {
        Row: {
          code: string;
          id: string;
          name: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          code?: string | null;
          id?: string | null;
          name?: string | null;
          sort_order?: number | null;
        };
        Update: {
          code?: string | null;
          id?: string | null;
          name?: string | null;
          sort_order?: number | null;
        };
        Relationships: [];
      };
      topic_prerequisites: {
        Row: {
          prerequisite_subject_id: string;
          prerequisite_topic_id: string;
          subject_id: string;
          topic_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'topic_prerequisites_prerequisite_topic_id_fkey';
            columns: ['prerequisite_topic_id'];
            isOneToOne: false;
            referencedRelation: 'admin_topics';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'topic_prerequisites_prerequisite_topic_id_fkey';
            columns: ['prerequisite_topic_id'];
            isOneToOne: false;
            referencedRelation: 'topics';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'topic_prerequisites_topic_id_fkey';
            columns: ['topic_id'];
            isOneToOne: false;
            referencedRelation: 'admin_topics';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'topic_prerequisites_topic_id_fkey';
            columns: ['topic_id'];
            isOneToOne: false;
            referencedRelation: 'topics';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'topics_subject_id_fkey';
            columns: ['prerequisite_subject_id'];
            isOneToOne: false;
            referencedRelation: 'subjects';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'topics_subject_id_fkey';
            columns: ['subject_id'];
            isOneToOne: false;
            referencedRelation: 'subjects';
            referencedColumns: ['id'];
          },
        ];
      };
      topics: {
        Row: {
          description: string | null;
          id: string;
          importance_score: number;
          name: string;
          parent_id: string | null;
          sort_order: number;
          subject_code: string;
          subject_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'topics_parent_same_subject_fkey';
            columns: ['subject_id', 'parent_id'];
            isOneToOne: false;
            referencedRelation: 'admin_topics';
            referencedColumns: ['subject_id', 'id'];
          },
          {
            foreignKeyName: 'topics_parent_same_subject_fkey';
            columns: ['subject_id', 'parent_id'];
            isOneToOne: false;
            referencedRelation: 'topics';
            referencedColumns: ['subject_id', 'id'];
          },
          {
            foreignKeyName: 'topics_subject_id_fkey';
            columns: ['subject_id'];
            isOneToOne: false;
            referencedRelation: 'subjects';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Functions: {
      create_exam_version: {
        Args: { p_exam_id: string };
        Returns: {
          exam_id: string;
          exam_version_id: string;
          source_version_id: string;
          version_no: number;
          version_status: string;
        }[];
      };
      create_question_group_version: {
        Args: { p_group_id: string };
        Returns: {
          group_id: string;
          group_version_id: string;
          version_no: number;
          version_status: string;
        }[];
      };
      create_question_version: {
        Args: { p_question_id: string };
        Returns: {
          question_id: string;
          question_version_id: string;
          version_no: number;
          version_status: string;
        }[];
      };
      finish_resource_upload: {
        Args: {
          p_accepted: boolean;
          p_file_size?: number;
          p_file_type?: string;
          p_resource_id: string;
          p_uploaded_by: string;
        };
        Returns: undefined;
      };
      get_attempt_payload: { Args: { p_attempt_id: string }; Returns: Json };
      get_attempt_review: { Args: { p_attempt_id: string }; Returns: Json };
      get_attempt_shuffle_seed: {
        Args: { p_exam_id: string; p_exam_version_id?: string };
        Returns: Json;
      };
      get_current_profile: {
        Args: Record<PropertyKey, never>;
        Returns: {
          full_name: string;
          roles: string[];
          user_id: string;
        }[];
      };
      get_exam_detail: {
        Args: { p_exam_id: string; p_version_id?: string };
        Returns: Json;
      };
      get_my_mistake_detail: { Args: { p_question_id: string }; Returns: Json };
      get_my_study_plan: { Args: Record<PropertyKey, never>; Returns: Json };
      get_pending_resource_upload: {
        Args: { p_resource_id: string };
        Returns: {
          file_type: string;
          object_key: string;
        }[];
      };
      get_resource_access: {
        Args: { p_resource_id: string };
        Returns: {
          external_url: string;
          file_type: string;
          id: string;
          resource_type: string;
          storage_path: string;
          title: string;
        }[];
      };
      get_student_analytics_charts: {
        Args: { p_period?: string };
        Returns: Json;
      };
      get_student_dashboard: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      get_study_plan_inputs: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      has_current_role: { Args: { role_name: string }; Returns: boolean };
      import_question_drafts: {
        Args: {
          p_file_name: string;
          p_idempotency_key: string;
          p_items: Json;
          p_source_format: string;
        };
        Returns: {
          created_count: number;
          created_question_ids: string[];
          job_id: string;
          replayed: boolean;
          skipped_count: number;
          skipped_row_numbers: number[];
          total_rows: number;
        }[];
      };
      list_authoring_questions: {
        Args: Record<PropertyKey, never>;
        Returns: {
          content: string;
          correct_option_index: number;
          created_at: string;
          created_by: string;
          difficulty: string;
          estimated_seconds: number;
          explanation: string;
          hint: string;
          options: Json;
          question_id: string;
          question_version_id: string;
          status: string;
          subject_id: string;
          updated_at: string;
          version_no: number;
        }[];
      };
      list_exams: {
        Args: { p_limit?: number; p_offset?: number; p_status?: string };
        Returns: {
          created_at: string;
          created_by: string;
          description: string;
          duration_minutes: number;
          exam_id: string;
          exam_type: string;
          published_at: string;
          question_count: number;
          scoring_method: string;
          section_count: number;
          status: string;
          title: string;
          total_count: number;
          total_points: number;
          updated_at: string;
          version_id: string;
          version_no: number;
          version_status: string;
        }[];
      };
      list_my_attempts: {
        Args: {
          p_limit?: number;
          p_mode?: string;
          p_offset?: number;
          p_status?: string;
        };
        Returns: Json;
      };
      list_my_mistakes: {
        Args: {
          p_limit?: number;
          p_min_wrong_count?: number;
          p_offset?: number;
          p_sort?: string;
          p_status?: string;
          p_subject_id?: string;
          p_topic_id?: string;
        };
        Returns: Json;
      };
      list_question_group_versions: {
        Args: { p_group_id: string };
        Returns: {
          content: string;
          created_at: string;
          group_version_id: string;
          question_count: number;
          title: string;
          version_no: number;
          version_status: string;
        }[];
      };
      list_question_groups: {
        Args: Record<PropertyKey, never>;
        Returns: {
          content: string;
          created_at: string;
          created_by: string;
          group_id: string;
          group_version_id: string;
          question_count: number;
          status: string;
          title: string;
          updated_at: string;
          version_no: number;
          version_status: string;
        }[];
      };
      list_question_versions: {
        Args: { p_question_id: string };
        Returns: {
          content: string;
          correct_option_index: number;
          created_at: string;
          difficulty: string;
          estimated_seconds: number;
          explanation: string;
          hint: string;
          options: Json;
          question_version_id: string;
          subject_id: string;
          version_no: number;
          version_status: string;
        }[];
      };
      publish_exam: {
        Args: { p_exam_id: string };
        Returns: {
          exam_id: string;
          exam_status: string;
          exam_version_id: string;
          published_at: string;
          question_count: number;
          section_count: number;
          total_points: number;
          version_no: number;
          version_status: string;
        }[];
      };
      publish_question: {
        Args: { p_question_id: string };
        Returns: {
          question_id: string;
          question_status: string;
          question_version_id: string;
          version_no: number;
          version_status: string;
        }[];
      };
      reorder_lessons: {
        Args: { p_lesson_ids: string[]; p_topic_id: string };
        Returns: undefined;
      };
      save_attempt_answers: {
        Args: {
          p_attempt_id: string;
          p_expected_revision: number;
          p_items: Json;
          p_mutation_id?: string;
          p_payload_hash?: string;
        };
        Returns: {
          attempt_id: string;
          is_replay: boolean;
          outcome: string;
          revision: number;
          saved_count: number;
          server_now: string;
          status: string;
        }[];
      };
      save_my_study_plan: {
        Args: {
          p_algorithm_version: string;
          p_end_date: string;
          p_items: Json;
          p_recommendations?: Json;
          p_start_date: string;
          p_title: string;
        };
        Returns: Json;
      };
      save_question_draft: {
        Args: {
          p_content: string;
          p_correct_option_index: number;
          p_difficulty?: string;
          p_estimated_seconds?: number;
          p_explanation?: string;
          p_hint?: string;
          p_options: string[];
          p_question_id?: string;
          p_scoring_rule_version?: string;
          p_subject_id: string;
        };
        Returns: {
          question_id: string;
          question_version_id: string;
          status: string;
          version_no: number;
        }[];
      };
      save_question_group_draft: {
        Args: { p_content: string; p_group_id?: string; p_title?: string };
        Returns: {
          group_id: string;
          group_version_id: string;
          status: string;
          version_no: number;
          version_status: string;
        }[];
      };
      search_resources: {
        Args: {
          p_page?: number;
          p_page_size?: number;
          p_q?: string;
          p_saved_only?: boolean;
          p_sort?: string;
          p_subject_id?: string;
          p_topic_id?: string;
          p_type?: string;
        };
        Returns: {
          bookmarked: boolean;
          created_at: string;
          description: string;
          file_size: number;
          file_type: string;
          id: string;
          resource_type: string;
          title: string;
          total_count: number;
        }[];
      };
      set_lesson_progress: {
        Args: {
          p_completed: boolean;
          p_lesson_id: string;
          p_progress_percent: number;
        };
        Returns: {
          completed_at: string;
          lesson_id: string;
          progress_percent: number;
          status: string;
          updated_at: string;
        }[];
      };
      set_my_mistake_reason: {
        Args: { p_question_id: string; p_reason: string };
        Returns: Json;
      };
      set_resource_bookmark: {
        Args: { p_resource_id: string; p_saved: boolean };
        Returns: undefined;
      };
      set_topic_importance: {
        Args: { p_importance_score: number; p_topic_id: string };
        Returns: Json;
      };
      start_attempt: {
        Args: {
          p_exam_id: string;
          p_exam_version_id?: string;
          p_mode?: string;
          p_snapshot_order?: Json;
          p_start_key?: string;
          p_start_payload_hash?: string;
        };
        Returns: {
          attempt_id: string;
          exam_id: string;
          exam_version_id: string;
          expires_at: string;
          is_replay: boolean;
          max_score: number;
          mode: string;
          question_count: number;
          revision: number;
          server_now: string;
          started_at: string;
          status: string;
        }[];
      };
      start_mistake_review_attempt: {
        Args: {
          p_question_ids: string[];
          p_start_key?: string;
          p_start_payload_hash?: string;
        };
        Returns: Json;
      };
      start_resource_upload: {
        Args: {
          p_description: string;
          p_file_size: number;
          p_file_type: string;
          p_resource_type: string;
          p_title: string;
        };
        Returns: {
          object_key: string;
          resource_id: string;
        }[];
      };
      submit_attempt: {
        Args: {
          p_attempt_id: string;
          p_mutation_id?: string;
          p_payload_hash?: string;
        };
        Returns: {
          attempt_id: string;
          blank_count: number;
          correct_count: number;
          finalized_at: string;
          is_replay: boolean;
          max_score: number;
          raw_score: number;
          revision: number;
          server_now: string;
          status: string;
          submitted_at: string;
          wrong_count: number;
        }[];
      };
      update_study_plan_item: {
        Args: {
          p_item_id: string;
          p_reason?: string;
          p_scheduled_date?: string;
          p_status?: string;
          p_target_questions?: number;
          p_task_type?: string;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  core: {
    Tables: {
      attempt_answers: {
        Row: {
          answered_at: string | null;
          attempt_question_id: string;
          awarded_points: number | null;
          is_correct: boolean | null;
          is_marked: boolean;
          selected_option_id: string | null;
          time_spent_seconds: number;
        };
        ComputedFields: never;
        Insert: {
          answered_at?: string | null;
          attempt_question_id: string;
          awarded_points?: number | null;
          is_correct?: boolean | null;
          is_marked?: boolean;
          selected_option_id?: string | null;
          time_spent_seconds?: number;
        };
        Update: {
          answered_at?: string | null;
          attempt_question_id?: string;
          awarded_points?: number | null;
          is_correct?: boolean | null;
          is_marked?: boolean;
          selected_option_id?: string | null;
          time_spent_seconds?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'attempt_answers_attempt_question_id_fkey';
            columns: ['attempt_question_id'];
            isOneToOne: true;
            referencedRelation: 'attempt_questions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attempt_answers_selected_option_id_fkey';
            columns: ['selected_option_id'];
            isOneToOne: false;
            referencedRelation: 'question_options';
            referencedColumns: ['id'];
          },
        ];
      };
      attempt_mutations: {
        Row: {
          attempt_id: string;
          created_at: string;
          mutation_id: string;
          operation: string;
          payload_hash: string;
          result: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          attempt_id: string;
          created_at?: string;
          mutation_id: string;
          operation: string;
          payload_hash: string;
          result: NonNullable<Json>;
        };
        Update: {
          attempt_id?: string;
          created_at?: string;
          mutation_id?: string;
          operation?: string;
          payload_hash?: string;
          result?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: 'attempt_mutations_attempt_id_fkey';
            columns: ['attempt_id'];
            isOneToOne: false;
            referencedRelation: 'attempts';
            referencedColumns: ['id'];
          },
        ];
      };
      attempt_questions: {
        Row: {
          attempt_id: string;
          exam_question_id: string | null;
          id: string;
          option_order: string[];
          points: number;
          question_version_id: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          attempt_id: string;
          exam_question_id?: string | null;
          id?: string;
          option_order?: string[];
          points: number;
          question_version_id: string;
          sort_order: number;
        };
        Update: {
          attempt_id?: string;
          exam_question_id?: string | null;
          id?: string;
          option_order?: string[];
          points?: number;
          question_version_id?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'attempt_questions_attempt_id_fkey';
            columns: ['attempt_id'];
            isOneToOne: false;
            referencedRelation: 'attempts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attempt_questions_exam_question_id_fkey';
            columns: ['exam_question_id'];
            isOneToOne: false;
            referencedRelation: 'exam_questions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attempt_questions_question_version_id_fkey';
            columns: ['question_version_id'];
            isOneToOne: false;
            referencedRelation: 'question_versions';
            referencedColumns: ['id'];
          },
        ];
      };
      attempt_topic_results: {
        Row: {
          accuracy: number | null;
          attempt_id: string;
          blank_weight: number;
          correct_weight: number;
          topic_id: string;
          total_weight: number;
        };
        ComputedFields: never;
        Insert: {
          accuracy?: number | null;
          attempt_id: string;
          blank_weight?: number;
          correct_weight?: number;
          topic_id: string;
          total_weight?: number;
        };
        Update: {
          accuracy?: number | null;
          attempt_id?: string;
          blank_weight?: number;
          correct_weight?: number;
          topic_id?: string;
          total_weight?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'attempt_topic_results_attempt_id_fkey';
            columns: ['attempt_id'];
            isOneToOne: false;
            referencedRelation: 'attempts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attempt_topic_results_topic_id_fkey';
            columns: ['topic_id'];
            isOneToOne: false;
            referencedRelation: 'topics';
            referencedColumns: ['id'];
          },
        ];
      };
      attempts: {
        Row: {
          exam_version_id: string | null;
          expires_at: string | null;
          finalized_at: string | null;
          id: string;
          max_score: number;
          mode: string;
          raw_score: number | null;
          revision: number;
          start_key: string | null;
          start_payload_hash: string | null;
          started_at: string;
          status: string;
          submitted_at: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          exam_version_id?: string | null;
          expires_at?: string | null;
          finalized_at?: string | null;
          id?: string;
          max_score?: number;
          mode: string;
          raw_score?: number | null;
          revision?: number;
          start_key?: string | null;
          start_payload_hash?: string | null;
          started_at?: string;
          status?: string;
          submitted_at?: string | null;
          user_id: string;
        };
        Update: {
          exam_version_id?: string | null;
          expires_at?: string | null;
          finalized_at?: string | null;
          id?: string;
          max_score?: number;
          mode?: string;
          raw_score?: number | null;
          revision?: number;
          start_key?: string | null;
          start_payload_hash?: string | null;
          started_at?: string;
          status?: string;
          submitted_at?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'attempts_exam_version_id_fkey';
            columns: ['exam_version_id'];
            isOneToOne: false;
            referencedRelation: 'exam_versions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attempts_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      content_import_jobs: {
        Row: {
          created_at: string;
          created_by: string;
          created_count: number;
          file_name: string;
          id: string;
          idempotency_key: string;
          result_summary: NonNullable<Json>;
          skipped_count: number;
          source_format: string;
          status: string;
          total_rows: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          created_count?: number;
          file_name: string;
          id?: string;
          idempotency_key: string;
          result_summary?: NonNullable<Json>;
          skipped_count?: number;
          source_format?: string;
          status?: string;
          total_rows: number;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          created_count?: number;
          file_name?: string;
          id?: string;
          idempotency_key?: string;
          result_summary?: NonNullable<Json>;
          skipped_count?: number;
          source_format?: string;
          status?: string;
          total_rows?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'content_import_jobs_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      daily_learning_stats: {
        Row: {
          blank_count: number;
          correct_count: number;
          questions_answered: number;
          study_date: string;
          study_seconds: number;
          updated_at: string;
          user_id: string;
          wrong_count: number;
        };
        ComputedFields: never;
        Insert: {
          blank_count?: number;
          correct_count?: number;
          questions_answered?: number;
          study_date: string;
          study_seconds?: number;
          updated_at?: string;
          user_id: string;
          wrong_count?: number;
        };
        Update: {
          blank_count?: number;
          correct_count?: number;
          questions_answered?: number;
          study_date?: string;
          study_seconds?: number;
          updated_at?: string;
          user_id?: string;
          wrong_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'daily_learning_stats_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      exam_questions: {
        Row: {
          exam_section_id: string;
          id: string;
          points: number;
          question_version_id: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          exam_section_id: string;
          id?: string;
          points: number;
          question_version_id: string;
          sort_order: number;
        };
        Update: {
          exam_section_id?: string;
          id?: string;
          points?: number;
          question_version_id?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'exam_questions_exam_section_id_fkey';
            columns: ['exam_section_id'];
            isOneToOne: false;
            referencedRelation: 'exam_sections';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'exam_questions_question_version_id_fkey';
            columns: ['question_version_id'];
            isOneToOne: false;
            referencedRelation: 'question_versions';
            referencedColumns: ['id'];
          },
        ];
      };
      exam_sections: {
        Row: {
          exam_version_id: string;
          id: string;
          sort_order: number;
          subject_id: string;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          exam_version_id: string;
          id?: string;
          sort_order: number;
          subject_id: string;
          title: string;
        };
        Update: {
          exam_version_id?: string;
          id?: string;
          sort_order?: number;
          subject_id?: string;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'exam_sections_exam_version_id_fkey';
            columns: ['exam_version_id'];
            isOneToOne: false;
            referencedRelation: 'exam_versions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'exam_sections_subject_id_fkey';
            columns: ['subject_id'];
            isOneToOne: false;
            referencedRelation: 'subjects';
            referencedColumns: ['id'];
          },
        ];
      };
      exam_versions: {
        Row: {
          created_at: string;
          duration_minutes: number | null;
          exam_id: string;
          feedback_release_at: string | null;
          id: string;
          published_at: string | null;
          score_release_at: string | null;
          scoring_method: string;
          version_no: number;
          version_status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          duration_minutes?: number | null;
          exam_id: string;
          feedback_release_at?: string | null;
          id?: string;
          published_at?: string | null;
          score_release_at?: string | null;
          scoring_method?: string;
          version_no?: number;
          version_status?: string;
        };
        Update: {
          created_at?: string;
          duration_minutes?: number | null;
          exam_id?: string;
          feedback_release_at?: string | null;
          id?: string;
          published_at?: string | null;
          score_release_at?: string | null;
          scoring_method?: string;
          version_no?: number;
          version_status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'exam_versions_exam_id_fkey';
            columns: ['exam_id'];
            isOneToOne: false;
            referencedRelation: 'exams';
            referencedColumns: ['id'];
          },
        ];
      };
      exams: {
        Row: {
          created_at: string;
          created_by: string;
          description: string | null;
          exam_type: string;
          id: string;
          status: string;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string;
          description?: string | null;
          exam_type?: string;
          id?: string;
          status?: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          description?: string | null;
          exam_type?: string;
          id?: string;
          status?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'exams_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      lesson_progress: {
        Row: {
          completed_at: string | null;
          lesson_id: string;
          progress_percent: number;
          status: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          completed_at?: string | null;
          lesson_id: string;
          progress_percent?: number;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          completed_at?: string | null;
          lesson_id?: string;
          progress_percent?: number;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'lesson_progress_lesson_id_fkey';
            columns: ['lesson_id'];
            isOneToOne: false;
            referencedRelation: 'lessons';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lesson_progress_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      lesson_resources: {
        Row: {
          lesson_id: string;
          resource_id: string;
        };
        ComputedFields: never;
        Insert: {
          lesson_id: string;
          resource_id: string;
        };
        Update: {
          lesson_id?: string;
          resource_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'lesson_resources_lesson_id_fkey';
            columns: ['lesson_id'];
            isOneToOne: false;
            referencedRelation: 'lessons';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lesson_resources_resource_id_fkey';
            columns: ['resource_id'];
            isOneToOne: false;
            referencedRelation: 'resources';
            referencedColumns: ['id'];
          },
        ];
      };
      lessons: {
        Row: {
          content: string | null;
          created_at: string;
          created_by: string;
          id: string;
          lesson_type: string | null;
          sort_order: number;
          status: string;
          title: string;
          topic_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          content?: string | null;
          created_at?: string;
          created_by?: string;
          id?: string;
          lesson_type?: string | null;
          sort_order?: number;
          status?: string;
          title: string;
          topic_id: string;
          updated_at?: string;
        };
        Update: {
          content?: string | null;
          created_at?: string;
          created_by?: string;
          id?: string;
          lesson_type?: string | null;
          sort_order?: number;
          status?: string;
          title?: string;
          topic_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'lessons_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
          {
            foreignKeyName: 'lessons_topic_id_fkey';
            columns: ['topic_id'];
            isOneToOne: false;
            referencedRelation: 'topics';
            referencedColumns: ['id'];
          },
        ];
      };
      mastery_snapshots: {
        Row: {
          distinct_questions_count: number;
          mastery_score: number;
          snapshot_date: string;
          topic_id: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          distinct_questions_count: number;
          mastery_score: number;
          snapshot_date: string;
          topic_id: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          distinct_questions_count?: number;
          mastery_score?: number;
          snapshot_date?: string;
          topic_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'mastery_snapshots_topic_id_fkey';
            columns: ['topic_id'];
            isOneToOne: false;
            referencedRelation: 'topics';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'mastery_snapshots_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      preview_examples: {
        Row: {
          id: number;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          id: number;
          title: string;
        };
        Update: {
          id?: number;
          title?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          avatar_path: string | null;
          created_at: string;
          full_name: string | null;
          status: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          avatar_path?: string | null;
          created_at?: string;
          full_name?: string | null;
          status?: string | null;
          user_id: string;
        };
        Update: {
          avatar_path?: string | null;
          created_at?: string;
          full_name?: string | null;
          status?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      question_group_versions: {
        Row: {
          content: string;
          created_at: string;
          group_id: string;
          id: string;
          title: string | null;
          version_no: number;
          version_status: string;
        };
        ComputedFields: never;
        Insert: {
          content: string;
          created_at?: string;
          group_id: string;
          id?: string;
          title?: string | null;
          version_no?: number;
          version_status?: string;
        };
        Update: {
          content?: string;
          created_at?: string;
          group_id?: string;
          id?: string;
          title?: string | null;
          version_no?: number;
          version_status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'question_group_versions_group_id_fkey';
            columns: ['group_id'];
            isOneToOne: false;
            referencedRelation: 'question_groups';
            referencedColumns: ['id'];
          },
        ];
      };
      question_groups: {
        Row: {
          created_at: string;
          created_by: string;
          id: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string;
          id?: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          id?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'question_groups_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      question_import_fingerprints: {
        Row: {
          content_hash: string;
          created_at: string;
          created_by: string;
          external_code: string | null;
          import_job_id: string;
          question_id: string;
          subject_id: string;
        };
        ComputedFields: never;
        Insert: {
          content_hash: string;
          created_at?: string;
          created_by: string;
          external_code?: string | null;
          import_job_id: string;
          question_id: string;
          subject_id: string;
        };
        Update: {
          content_hash?: string;
          created_at?: string;
          created_by?: string;
          external_code?: string | null;
          import_job_id?: string;
          question_id?: string;
          subject_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'question_import_fingerprints_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
          {
            foreignKeyName: 'question_import_fingerprints_import_job_id_fkey';
            columns: ['import_job_id'];
            isOneToOne: false;
            referencedRelation: 'content_import_jobs';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'question_import_fingerprints_question_id_fkey';
            columns: ['question_id'];
            isOneToOne: true;
            referencedRelation: 'questions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'question_import_fingerprints_subject_id_fkey';
            columns: ['subject_id'];
            isOneToOne: false;
            referencedRelation: 'subjects';
            referencedColumns: ['id'];
          },
        ];
      };
      question_options: {
        Row: {
          content: string;
          id: string;
          question_version_id: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          content: string;
          id?: string;
          question_version_id: string;
          sort_order: number;
        };
        Update: {
          content?: string;
          id?: string;
          question_version_id?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'question_options_question_version_id_fkey';
            columns: ['question_version_id'];
            isOneToOne: false;
            referencedRelation: 'question_versions';
            referencedColumns: ['id'];
          },
        ];
      };
      question_tags: {
        Row: {
          question_version_id: string;
          tag_id: string;
        };
        ComputedFields: never;
        Insert: {
          question_version_id: string;
          tag_id: string;
        };
        Update: {
          question_version_id?: string;
          tag_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'question_tags_question_version_id_fkey';
            columns: ['question_version_id'];
            isOneToOne: false;
            referencedRelation: 'question_versions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'question_tags_tag_id_fkey';
            columns: ['tag_id'];
            isOneToOne: false;
            referencedRelation: 'tags';
            referencedColumns: ['id'];
          },
        ];
      };
      question_topics: {
        Row: {
          is_primary: boolean;
          question_version_id: string;
          topic_id: string;
          weight: number;
        };
        ComputedFields: never;
        Insert: {
          is_primary?: boolean;
          question_version_id: string;
          topic_id: string;
          weight: number;
        };
        Update: {
          is_primary?: boolean;
          question_version_id?: string;
          topic_id?: string;
          weight?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'question_topics_question_version_id_fkey';
            columns: ['question_version_id'];
            isOneToOne: false;
            referencedRelation: 'question_versions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'question_topics_topic_id_fkey';
            columns: ['topic_id'];
            isOneToOne: false;
            referencedRelation: 'topics';
            referencedColumns: ['id'];
          },
        ];
      };
      question_versions: {
        Row: {
          content: string;
          created_at: string;
          difficulty: string | null;
          estimated_seconds: number | null;
          explanation: string | null;
          group_version_id: string | null;
          hint: string | null;
          id: string;
          question_id: string;
          subject_id: string;
          version_no: number;
          version_status: string;
        };
        ComputedFields: never;
        Insert: {
          content: string;
          created_at?: string;
          difficulty?: string | null;
          estimated_seconds?: number | null;
          explanation?: string | null;
          group_version_id?: string | null;
          hint?: string | null;
          id?: string;
          question_id: string;
          subject_id: string;
          version_no?: number;
          version_status?: string;
        };
        Update: {
          content?: string;
          created_at?: string;
          difficulty?: string | null;
          estimated_seconds?: number | null;
          explanation?: string | null;
          group_version_id?: string | null;
          hint?: string | null;
          id?: string;
          question_id?: string;
          subject_id?: string;
          version_no?: number;
          version_status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'question_versions_group_version_id_fkey';
            columns: ['group_version_id'];
            isOneToOne: false;
            referencedRelation: 'question_group_versions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'question_versions_question_id_fkey';
            columns: ['question_id'];
            isOneToOne: false;
            referencedRelation: 'questions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'question_versions_subject_id_fkey';
            columns: ['subject_id'];
            isOneToOne: false;
            referencedRelation: 'subjects';
            referencedColumns: ['id'];
          },
        ];
      };
      questions: {
        Row: {
          created_at: string;
          created_by: string;
          id: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string;
          id?: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          id?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'questions_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      recommendations: {
        Row: {
          algorithm_version: string;
          created_at: string;
          id: string;
          priority_score: number | null;
          reason: string;
          recommendation_type: string;
          status: string;
          topic_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          algorithm_version?: string;
          created_at?: string;
          id?: string;
          priority_score?: number | null;
          reason: string;
          recommendation_type: string;
          status?: string;
          topic_id: string;
          user_id: string;
        };
        Update: {
          algorithm_version?: string;
          created_at?: string;
          id?: string;
          priority_score?: number | null;
          reason?: string;
          recommendation_type?: string;
          status?: string;
          topic_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'recommendations_topic_id_fkey';
            columns: ['topic_id'];
            isOneToOne: false;
            referencedRelation: 'topics';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'recommendations_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      resource_bookmarks: {
        Row: {
          created_at: string;
          resource_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          resource_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          resource_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'resource_bookmarks_resource_id_fkey';
            columns: ['resource_id'];
            isOneToOne: false;
            referencedRelation: 'resources';
            referencedColumns: ['id'];
          },
        ];
      };
      resources: {
        Row: {
          created_at: string;
          description: string | null;
          external_url: string | null;
          file_size: number | null;
          file_type: string | null;
          id: string;
          resource_type: string;
          search_document: unknown;
          status: string;
          storage_path: string | null;
          title: string;
          updated_at: string;
          uploaded_by: string;
          visibility: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string | null;
          external_url?: string | null;
          file_size?: number | null;
          file_type?: string | null;
          id?: string;
          resource_type: string;
          search_document?: never;
          status?: string;
          storage_path?: string | null;
          title: string;
          updated_at?: string;
          uploaded_by?: string;
          visibility?: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          external_url?: string | null;
          file_size?: number | null;
          file_type?: string | null;
          id?: string;
          resource_type?: string;
          search_document?: never;
          status?: string;
          storage_path?: string | null;
          title?: string;
          updated_at?: string;
          uploaded_by?: string;
          visibility?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'resources_uploaded_by_fkey';
            columns: ['uploaded_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      review_schedules: {
        Row: {
          id: string;
          interval_days: number;
          next_review_at: string;
          question_id: string;
          repetition_count: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          interval_days?: number;
          next_review_at: string;
          question_id: string;
          repetition_count?: number;
          user_id: string;
        };
        Update: {
          id?: string;
          interval_days?: number;
          next_review_at?: string;
          question_id?: string;
          repetition_count?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'review_schedules_question_id_fkey';
            columns: ['question_id'];
            isOneToOne: false;
            referencedRelation: 'questions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'review_schedules_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      roles: {
        Row: {
          id: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          name: string;
        };
        Update: {
          id?: string;
          name?: string;
        };
        Relationships: [];
      };
      student_mistakes: {
        Row: {
          last_wrong_at: string;
          latest_wrong_attempt_question_id: string | null;
          mistake_reason: string | null;
          question_id: string;
          resolved_at: string | null;
          user_id: string;
          wrong_count: number;
        };
        ComputedFields: never;
        Insert: {
          last_wrong_at: string;
          latest_wrong_attempt_question_id?: string | null;
          mistake_reason?: string | null;
          question_id: string;
          resolved_at?: string | null;
          user_id: string;
          wrong_count?: number;
        };
        Update: {
          last_wrong_at?: string;
          latest_wrong_attempt_question_id?: string | null;
          mistake_reason?: string | null;
          question_id?: string;
          resolved_at?: string | null;
          user_id?: string;
          wrong_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'student_mistakes_latest_wrong_attempt_question_id_fkey';
            columns: ['latest_wrong_attempt_question_id'];
            isOneToOne: false;
            referencedRelation: 'attempt_questions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'student_mistakes_question_id_fkey';
            columns: ['question_id'];
            isOneToOne: false;
            referencedRelation: 'questions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'student_mistakes_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      student_settings: {
        Row: {
          daily_study_minutes: number | null;
          exam_date: string | null;
          target_score: number | null;
          time_zone: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          daily_study_minutes?: number | null;
          exam_date?: string | null;
          target_score?: number | null;
          time_zone?: string | null;
          user_id: string;
        };
        Update: {
          daily_study_minutes?: number | null;
          exam_date?: string | null;
          target_score?: number | null;
          time_zone?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'student_settings_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      student_subject_stats: {
        Row: {
          accuracy: number | null;
          subject_id: string;
          total_answered: number;
          total_blank: number;
          total_correct: number;
          total_wrong: number;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          accuracy?: number | null;
          subject_id: string;
          total_answered?: number;
          total_blank?: number;
          total_correct?: number;
          total_wrong?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          accuracy?: number | null;
          subject_id?: string;
          total_answered?: number;
          total_blank?: number;
          total_correct?: number;
          total_wrong?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'student_subject_stats_subject_id_fkey';
            columns: ['subject_id'];
            isOneToOne: false;
            referencedRelation: 'subjects';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'student_subject_stats_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      student_topic_stats: {
        Row: {
          attempts_count: number;
          blank_weight: number;
          correct_weight: number;
          last_practiced_at: string | null;
          mastery_score: number | null;
          topic_id: string;
          total_weight: number;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempts_count?: number;
          blank_weight?: number;
          correct_weight?: number;
          last_practiced_at?: string | null;
          mastery_score?: number | null;
          topic_id: string;
          total_weight?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          attempts_count?: number;
          blank_weight?: number;
          correct_weight?: number;
          last_practiced_at?: string | null;
          mastery_score?: number | null;
          topic_id?: string;
          total_weight?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'student_topic_stats_topic_id_fkey';
            columns: ['topic_id'];
            isOneToOne: false;
            referencedRelation: 'topics';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'student_topic_stats_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      study_plan_item_attempts: {
        Row: {
          attempt_id: string;
          plan_item_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempt_id: string;
          plan_item_id: string;
        };
        Update: {
          attempt_id?: string;
          plan_item_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'study_plan_item_attempts_attempt_id_fkey';
            columns: ['attempt_id'];
            isOneToOne: false;
            referencedRelation: 'attempts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'study_plan_item_attempts_plan_item_id_fkey';
            columns: ['plan_item_id'];
            isOneToOne: false;
            referencedRelation: 'study_plan_items';
            referencedColumns: ['id'];
          },
        ];
      };
      study_plan_items: {
        Row: {
          id: string;
          lesson_id: string | null;
          plan_id: string;
          reason: string;
          scheduled_date: string;
          status: string;
          target_questions: number;
          task_type: string;
          topic_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          lesson_id?: string | null;
          plan_id: string;
          reason: string;
          scheduled_date: string;
          status?: string;
          target_questions?: number;
          task_type: string;
          topic_id: string;
        };
        Update: {
          id?: string;
          lesson_id?: string | null;
          plan_id?: string;
          reason?: string;
          scheduled_date?: string;
          status?: string;
          target_questions?: number;
          task_type?: string;
          topic_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'study_plan_items_lesson_id_fkey';
            columns: ['lesson_id'];
            isOneToOne: false;
            referencedRelation: 'lessons';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'study_plan_items_plan_id_fkey';
            columns: ['plan_id'];
            isOneToOne: false;
            referencedRelation: 'study_plans';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'study_plan_items_topic_id_fkey';
            columns: ['topic_id'];
            isOneToOne: false;
            referencedRelation: 'topics';
            referencedColumns: ['id'];
          },
        ];
      };
      study_plans: {
        Row: {
          algorithm_version: string;
          end_date: string;
          generated_at: string;
          id: string;
          start_date: string;
          status: string;
          title: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          algorithm_version?: string;
          end_date: string;
          generated_at?: string;
          id?: string;
          start_date: string;
          status?: string;
          title: string;
          user_id: string;
        };
        Update: {
          algorithm_version?: string;
          end_date?: string;
          generated_at?: string;
          id?: string;
          start_date?: string;
          status?: string;
          title?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'study_plans_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      subjects: {
        Row: {
          code: string;
          id: string;
          name: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          id?: string;
          name: string;
          sort_order: number;
        };
        Update: {
          code?: string;
          id?: string;
          name?: string;
          sort_order?: number;
        };
        Relationships: [];
      };
      tags: {
        Row: {
          created_at: string;
          id: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
        };
        Relationships: [];
      };
      topic_prerequisites: {
        Row: {
          prerequisite_topic_id: string;
          topic_id: string;
        };
        ComputedFields: never;
        Insert: {
          prerequisite_topic_id: string;
          topic_id: string;
        };
        Update: {
          prerequisite_topic_id?: string;
          topic_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'topic_prerequisites_prerequisite_topic_id_fkey';
            columns: ['prerequisite_topic_id'];
            isOneToOne: false;
            referencedRelation: 'topics';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'topic_prerequisites_topic_id_fkey';
            columns: ['topic_id'];
            isOneToOne: false;
            referencedRelation: 'topics';
            referencedColumns: ['id'];
          },
        ];
      };
      topic_resources: {
        Row: {
          resource_id: string;
          topic_id: string;
        };
        ComputedFields: never;
        Insert: {
          resource_id: string;
          topic_id: string;
        };
        Update: {
          resource_id?: string;
          topic_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'topic_resources_resource_id_fkey';
            columns: ['resource_id'];
            isOneToOne: false;
            referencedRelation: 'resources';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'topic_resources_topic_id_fkey';
            columns: ['topic_id'];
            isOneToOne: false;
            referencedRelation: 'topics';
            referencedColumns: ['id'];
          },
        ];
      };
      topics: {
        Row: {
          description: string | null;
          id: string;
          importance_score: number;
          name: string;
          parent_id: string | null;
          sort_order: number;
          status: string | null;
          subject_id: string;
        };
        ComputedFields: never;
        Insert: {
          description?: string | null;
          id?: string;
          importance_score?: number;
          name: string;
          parent_id?: string | null;
          sort_order?: number;
          status?: string | null;
          subject_id: string;
        };
        Update: {
          description?: string | null;
          id?: string;
          importance_score?: number;
          name?: string;
          parent_id?: string | null;
          sort_order?: number;
          status?: string | null;
          subject_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'topics_parent_same_subject_fkey';
            columns: ['subject_id', 'parent_id'];
            isOneToOne: false;
            referencedRelation: 'topics';
            referencedColumns: ['subject_id', 'id'];
          },
          {
            foreignKeyName: 'topics_subject_id_fkey';
            columns: ['subject_id'];
            isOneToOne: false;
            referencedRelation: 'subjects';
            referencedColumns: ['id'];
          },
        ];
      };
      user_roles: {
        Row: {
          role_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          role_id: string;
          user_id: string;
        };
        Update: {
          role_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'user_roles_role_id_fkey';
            columns: ['role_id'];
            isOneToOne: false;
            referencedRelation: 'roles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'user_roles_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'api'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] &
        DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] &
        DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema['CompositeTypes']
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  api: {
    Enums: {},
  },
  core: {
    Enums: {},
  },
} as const;
