-- ============================================================================
-- Migración: Ficha Antropométrica, Anamnesis Clínica y Evaluación Física
-- Diseño 100% Multi-Idioma (catálogos normalizados *_lang: 1=Español, 2=Inglés)
-- Base de datos: gimnasio (local) / sofguarc_gym (producción)
-- Seguro para ejecutar múltiples veces (IF NOT EXISTS + INSERT IGNORE)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. CATÁLOGOS MULTI-IDIOMA
-- ----------------------------------------------------------------------------

-- 1.1 Condiciones Médicas
CREATE TABLE IF NOT EXISTS `medical_conditions` (
  `medical_condition_id` int NOT NULL AUTO_INCREMENT,
  `code` varchar(50) NOT NULL,
  `sort_order` int NOT NULL DEFAULT 0,
  `status_id` int NOT NULL DEFAULT 1,
  PRIMARY KEY (`medical_condition_id`),
  UNIQUE KEY `idx_mc_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `medical_conditions_lang` (
  `medical_condition_lang_id` int NOT NULL AUTO_INCREMENT,
  `medical_condition_id` int NOT NULL,
  `language_id` int NOT NULL,
  `description` varchar(120) NOT NULL,
  `status_id` int NOT NULL DEFAULT 1,
  PRIMARY KEY (`medical_condition_lang_id`),
  UNIQUE KEY `idx_mcl_cond_lang` (`medical_condition_id`, `language_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `medical_conditions` (`medical_condition_id`, `code`, `sort_order`, `status_id`) VALUES
(1, 'cardiac', 1, 1),
(2, 'hypertension', 2, 1),
(3, 'diabetes', 3, 1),
(4, 'asthma', 4, 1),
(5, 'thyroid', 5, 1),
(6, 'cholesterol', 6, 1),
(7, 'allergies', 7, 1),
(8, 'other', 8, 1);

INSERT IGNORE INTO `medical_conditions_lang` (`medical_condition_id`, `language_id`, `description`, `status_id`) VALUES
(1, 1, 'Problemas cardíacos', 1),
(1, 2, 'Heart conditions', 1),
(2, 1, 'Hipertensión arterial', 1),
(2, 2, 'High blood pressure (Hypertension)', 1),
(3, 1, 'Diabetes', 1),
(3, 2, 'Diabetes', 1),
(4, 1, 'Asma / Respiratorios', 1),
(4, 2, 'Asthma / Respiratory conditions', 1),
(5, 1, 'Tiroides / Metabólicos', 1),
(5, 2, 'Thyroid / Metabolic conditions', 1),
(6, 1, 'Colesterol / Triglicéridos', 1),
(6, 2, 'Cholesterol / Triglycerides', 1),
(7, 1, 'Alergias relevantes', 1),
(7, 2, 'Relevant allergies', 1),
(8, 1, 'Otra condición', 1),
(8, 2, 'Other condition', 1);

-- 1.2 Nivel de Experiencia Previa (incluye activity_multiplier para TDEE)
CREATE TABLE IF NOT EXISTS `experience_levels` (
  `experience_level_id` int NOT NULL AUTO_INCREMENT,
  `code` varchar(40) NOT NULL,
  `activity_multiplier` decimal(4,3) NOT NULL DEFAULT 1.375 COMMENT 'Multiplicador de actividad para cálculo de TDEE',
  `sort_order` int NOT NULL DEFAULT 0,
  `status_id` int NOT NULL DEFAULT 1,
  PRIMARY KEY (`experience_level_id`),
  UNIQUE KEY `idx_el_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `experience_levels_lang` (
  `experience_level_lang_id` int NOT NULL AUTO_INCREMENT,
  `experience_level_id` int NOT NULL,
  `language_id` int NOT NULL,
  `name` varchar(60) NOT NULL,
  `description` varchar(160) NOT NULL,
  `status_id` int NOT NULL DEFAULT 1,
  PRIMARY KEY (`experience_level_lang_id`),
  UNIQUE KEY `idx_ell_level_lang` (`experience_level_id`, `language_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `experience_levels` (`experience_level_id`, `code`, `activity_multiplier`, `sort_order`, `status_id`) VALUES
(1, 'sedentary', 1.200, 1, 1),
(2, 'beginner', 1.375, 2, 1),
(3, 'intermediate', 1.550, 3, 1),
(4, 'advanced', 1.725, 4, 1);

INSERT IGNORE INTO `experience_levels_lang` (`experience_level_id`, `language_id`, `name`, `description`, `status_id`) VALUES
(1, 1, 'Sedentario', 'Sedentario (sin actividad regular)', 1),
(1, 2, 'Sedentary', 'Sedentary (no regular activity)', 1),
(2, 1, 'Principiante', 'Principiante (menos de 6 meses)', 1),
(2, 2, 'Beginner', 'Beginner (less than 6 months)', 1),
(3, 1, 'Intermedio', 'Intermedio (6 meses a 2 años)', 1),
(3, 2, 'Intermediate', 'Intermediate (6 months to 2 years)', 1),
(4, 1, 'Avanzado', 'Avanzado (más de 2 años constante)', 1),
(4, 2, 'Advanced', 'Advanced (more than 2 years consistent)', 1);

-- 1.3 Objetivos Principales Fitness
CREATE TABLE IF NOT EXISTS `fitness_goals` (
  `fitness_goal_id` int NOT NULL AUTO_INCREMENT,
  `code` varchar(50) NOT NULL,
  `sort_order` int NOT NULL DEFAULT 0,
  `status_id` int NOT NULL DEFAULT 1,
  PRIMARY KEY (`fitness_goal_id`),
  UNIQUE KEY `idx_fg_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fitness_goals_lang` (
  `fitness_goal_lang_id` int NOT NULL AUTO_INCREMENT,
  `fitness_goal_id` int NOT NULL,
  `language_id` int NOT NULL,
  `description` varchar(120) NOT NULL,
  `status_id` int NOT NULL DEFAULT 1,
  PRIMARY KEY (`fitness_goal_lang_id`),
  UNIQUE KEY `idx_fgl_goal_lang` (`fitness_goal_id`, `language_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `fitness_goals` (`fitness_goal_id`, `code`, `sort_order`, `status_id`) VALUES
(1, 'fat_loss', 1, 1),
(2, 'hypertrophy', 2, 1),
(3, 'conditioning', 3, 1),
(4, 'strength_performance', 4, 1),
(5, 'recomposition', 5, 1),
(6, 'rehabilitation_health', 6, 1),
(7, 'maintenance', 7, 1);

INSERT IGNORE INTO `fitness_goals_lang` (`fitness_goal_id`, `language_id`, `description`, `status_id`) VALUES
(1, 1, 'Pérdida de grasa', 1),
(1, 2, 'Fat loss', 1),
(2, 1, 'Hipertrofia / Ganancia muscular', 1),
(2, 2, 'Hypertrophy / Muscle gain', 1),
(3, 1, 'Acondicionamiento físico', 1),
(3, 2, 'Physical conditioning', 1),
(4, 1, 'Fuerza y rendimiento', 1),
(4, 2, 'Strength & performance', 1),
(5, 1, 'Recomposición corporal', 1),
(5, 2, 'Body recomposition', 1),
(6, 1, 'Rehabilitación / Salud', 1),
(6, 2, 'Rehabilitation / Health', 1),
(7, 1, 'Mantenimiento', 1),
(7, 2, 'Maintenance', 1);

-- 1.4 Frecuencia de Hábitos (Tabaco / Alcohol)
CREATE TABLE IF NOT EXISTS `habit_frequencies` (
  `habit_frequency_id` int NOT NULL AUTO_INCREMENT,
  `code` varchar(30) NOT NULL,
  `sort_order` int NOT NULL DEFAULT 0,
  `status_id` int NOT NULL DEFAULT 1,
  PRIMARY KEY (`habit_frequency_id`),
  UNIQUE KEY `idx_hf_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `habit_frequencies_lang` (
  `habit_frequency_lang_id` int NOT NULL AUTO_INCREMENT,
  `habit_frequency_id` int NOT NULL,
  `language_id` int NOT NULL,
  `description` varchar(80) NOT NULL,
  `status_id` int NOT NULL DEFAULT 1,
  PRIMARY KEY (`habit_frequency_lang_id`),
  UNIQUE KEY `idx_hfl_freq_lang` (`habit_frequency_id`, `language_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `habit_frequencies` (`habit_frequency_id`, `code`, `sort_order`, `status_id`) VALUES
(1, 'no', 1, 1),
(2, 'occasional', 2, 1),
(3, 'frequent', 3, 1);

INSERT IGNORE INTO `habit_frequencies_lang` (`habit_frequency_id`, `language_id`, `description`, `status_id`) VALUES
(1, 1, 'No consume', 1),
(1, 2, 'Does not consume', 1),
(2, 1, 'Ocasional / Social', 1),
(2, 2, 'Occasional / Social', 1),
(3, 1, 'Frecuente', 1),
(3, 2, 'Frequent', 1);

-- ----------------------------------------------------------------------------
-- 2. FICHA MÉDICA / ANAMNESIS DEL CLIENTE
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `user_health_profiles` (
  `health_profile_id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint unsigned NOT NULL COMMENT 'Cliente (users.user_id)',
  `gym_id` int NOT NULL COMMENT 'Gimnasio (gyms.gym_id)',
  `medical_conditions_notes` text DEFAULT NULL COMMENT 'Detalle adicional de condiciones médicas',
  `injuries_surgeries` text DEFAULT NULL COMMENT 'Lesiones o cirugías (columna, rodillas, hombros, articulaciones)',
  `experience_level_id` int DEFAULT NULL COMMENT 'FK lógica a experience_levels.experience_level_id',
  `fitness_goal_id` int DEFAULT NULL COMMENT 'FK lógica a fitness_goals.fitness_goal_id',
  `sleep_hours_avg` decimal(3,1) DEFAULT NULL COMMENT 'Horas promedio de sueño',
  `smoking_frequency_id` int NOT NULL DEFAULT 1 COMMENT 'FK lógica a habit_frequencies.habit_frequency_id',
  `alcohol_frequency_id` int NOT NULL DEFAULT 1 COMMENT 'FK lógica a habit_frequencies.habit_frequency_id',
  `follows_nutrition_plan` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1=Sigue plan nutricional, 0=No',
  `nutrition_plan_notes` text DEFAULT NULL COMMENT 'Detalle del plan nutricional',
  `medical_clearance` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1=Cuenta con apto médico, 0=No',
  `medical_certificate_file` varchar(255) DEFAULT NULL COMMENT 'Ruta relativa privada del certificado médico (PDF/imagen)',
  `medical_certificate_original_name` varchar(255) DEFAULT NULL COMMENT 'Nombre original del archivo subido',
  `medical_clearance_date` date DEFAULT NULL COMMENT 'Fecha de emisión del apto médico',
  `created_by_user_id` bigint unsigned DEFAULT NULL COMMENT 'Usuario (admin/entrenador) que creó la ficha',
  `updated_by_user_id` bigint unsigned DEFAULT NULL COMMENT 'Último usuario que actualizó la ficha',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`health_profile_id`),
  UNIQUE KEY `idx_health_user_gym` (`user_id`, `gym_id`),
  KEY `idx_health_gym` (`gym_id`),
  KEY `idx_health_exp` (`experience_level_id`),
  KEY `idx_health_goal` (`fitness_goal_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_health_medical_conditions` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `health_profile_id` bigint unsigned NOT NULL,
  `medical_condition_id` int NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `idx_uhmc_profile_cond` (`health_profile_id`, `medical_condition_id`),
  KEY `idx_uhmc_cond` (`medical_condition_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 3. ENTRENADORES A CARGO Y EVALUACIONES FÍSICAS PERIÓDICAS
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `gym_client_trainers` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `gym_id` int NOT NULL,
  `client_user_id` bigint unsigned NOT NULL COMMENT 'Cliente (users.user_id)',
  `trainer_user_id` bigint unsigned NOT NULL COMMENT 'Entrenador a cargo (users.user_id)',
  `assigned_by_user_id` bigint unsigned DEFAULT NULL COMMENT 'Admin/Entrenador que realizó la asignación',
  `is_primary` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1=Entrenador principal',
  `status_id` int NOT NULL DEFAULT 1 COMMENT '1=Activo, 2=Inactivo',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `idx_client_trainer_gym` (`gym_id`, `client_user_id`, `trainer_user_id`),
  KEY `idx_trainer_lookup` (`gym_id`, `trainer_user_id`, `status_id`),
  KEY `idx_client_lookup` (`gym_id`, `client_user_id`, `status_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physical_evaluations` (
  `evaluation_id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint unsigned NOT NULL COMMENT 'Cliente evaluado (users.user_id)',
  `gym_id` int NOT NULL COMMENT 'Gimnasio (gyms.gym_id)',
  `evaluation_date` date NOT NULL COMMENT 'Fecha de la evaluación',
  `goal_notes` varchar(255) DEFAULT NULL COMMENT 'Objetivo de esta etapa',
  `trainer_notes` text DEFAULT NULL COMMENT 'Observaciones y recomendaciones del entrenador',

  -- Medidas básicas manuales
  `weight_kg` decimal(5,2) DEFAULT NULL,
  `height_cm` decimal(5,2) DEFAULT NULL,

  -- Perímetros corporales (cm)
  `neck_cm` decimal(5,2) DEFAULT NULL,
  `shoulders_cm` decimal(5,2) DEFAULT NULL,
  `chest_cm` decimal(5,2) DEFAULT NULL,
  `waist_cm` decimal(5,2) DEFAULT NULL,
  `abdomen_cm` decimal(5,2) DEFAULT NULL,
  `hip_cm` decimal(5,2) DEFAULT NULL,
  `arm_relaxed_left_cm` decimal(5,2) DEFAULT NULL,
  `arm_relaxed_right_cm` decimal(5,2) DEFAULT NULL,
  `arm_flexed_left_cm` decimal(5,2) DEFAULT NULL,
  `arm_flexed_right_cm` decimal(5,2) DEFAULT NULL,
  `forearm_left_cm` decimal(5,2) DEFAULT NULL,
  `forearm_right_cm` decimal(5,2) DEFAULT NULL,
  `thigh_left_cm` decimal(5,2) DEFAULT NULL,
  `thigh_right_cm` decimal(5,2) DEFAULT NULL,
  `calf_left_cm` decimal(5,2) DEFAULT NULL,
  `calf_right_cm` decimal(5,2) DEFAULT NULL,

  -- Pliegues cutáneos con plicómetro (mm)
  `skinfold_triceps_mm` decimal(5,2) DEFAULT NULL,
  `skinfold_biceps_mm` decimal(5,2) DEFAULT NULL,
  `skinfold_subscapular_mm` decimal(5,2) DEFAULT NULL,
  `skinfold_chest_mm` decimal(5,2) DEFAULT NULL,
  `skinfold_midaxillary_mm` decimal(5,2) DEFAULT NULL,
  `skinfold_suprailiac_mm` decimal(5,2) DEFAULT NULL,
  `skinfold_abdominal_mm` decimal(5,2) DEFAULT NULL,
  `skinfold_thigh_mm` decimal(5,2) DEFAULT NULL,
  `skinfold_calf_mm` decimal(5,2) DEFAULT NULL,

  -- Signos vitales y pruebas físicas
  `resting_heart_rate` int DEFAULT NULL COMMENT 'Frecuencia cardíaca en reposo (lpm)',
  `blood_pressure_systolic` int DEFAULT NULL COMMENT 'Presión sistólica (mmHg)',
  `blood_pressure_diastolic` int DEFAULT NULL COMMENT 'Presión diastólica (mmHg)',
  `test_pushups_reps` int DEFAULT NULL COMMENT 'Flexiones (repeticiones)',
  `test_situps_reps` int DEFAULT NULL COMMENT 'Abdominales (repeticiones)',
  `test_squats_reps` int DEFAULT NULL COMMENT 'Sentadillas (repeticiones)',
  `test_plank_seconds` int DEFAULT NULL COMMENT 'Plancha isométrica (segundos)',
  `test_flexibility_cm` decimal(5,2) DEFAULT NULL COMMENT 'Flexibilidad sit-and-reach (cm)',
  `test_cardio_notes` text DEFAULT NULL COMMENT 'Prueba de resistencia / cardio',

  -- Campos calculados automáticamente (almacenados para reportes y gráficas rápidas)
  `bmi` decimal(5,2) DEFAULT NULL,
  `bmi_category` varchar(60) DEFAULT NULL,
  `waist_hip_ratio` decimal(5,3) DEFAULT NULL,
  `waist_hip_risk` varchar(60) DEFAULT NULL,
  `waist_height_ratio` decimal(5,3) DEFAULT NULL,
  `skinfolds_sum_mm` decimal(6,2) DEFAULT NULL,
  `body_density` decimal(6,4) DEFAULT NULL,
  `body_fat_percentage` decimal(5,2) DEFAULT NULL,
  `body_fat_method` varchar(80) DEFAULT NULL,
  `fat_mass_kg` decimal(5,2) DEFAULT NULL,
  `lean_mass_kg` decimal(5,2) DEFAULT NULL,
  `bmr_kcal` int DEFAULT NULL,
  `tdee_kcal` int DEFAULT NULL,

  -- Fotos de progreso (rutas privadas relativas)
  `photo_front` varchar(255) DEFAULT NULL,
  `photo_side` varchar(255) DEFAULT NULL,
  `photo_back` varchar(255) DEFAULT NULL,

  -- Auditoría de creación y actualización
  `created_by_user_id` bigint unsigned NOT NULL COMMENT 'Admin/Entrenador que creó el registro',
  `updated_by_user_id` bigint unsigned DEFAULT NULL COMMENT 'Admin/Entrenador que realizó la última edición',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (`evaluation_id`),
  KEY `idx_eval_user_gym_date` (`user_id`, `gym_id`, `evaluation_date`),
  KEY `idx_eval_gym_date` (`gym_id`, `evaluation_date`),
  KEY `idx_eval_created_by` (`created_by_user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `physical_evaluation_trainers` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `evaluation_id` bigint unsigned NOT NULL,
  `trainer_user_id` bigint unsigned NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `idx_eval_trainer` (`evaluation_id`, `trainer_user_id`),
  KEY `idx_pet_trainer` (`trainer_user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
