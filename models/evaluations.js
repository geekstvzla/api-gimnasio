const dbConn = require('../config/database.js');
const { calculateAge, calculateAnthropometry, toNum, toNonNegNum, round } = require('../utils/anthropometry.js');

const promiseDb = () => dbConn.promise();

const resolveLanguageId = (langId = 'esp') => {
    const clean = String(langId || 'esp').trim().toLowerCase();
    if (clean === 'eng' || clean === 'en' || clean === '2') return 2;
    const asNum = Number(clean);
    if (Number.isInteger(asNum) && asNum > 0) return asNum;
    return 1;
};

const getEvaluationCatalogs = async (langId = 'esp') => {
    const languageId = resolveLanguageId(langId);

    const [mcRows] = await promiseDb().query(
        `SELECT mc.medical_condition_id AS id, mc.code,
                COALESCE(mcl.description, mcl_es.description, mc.code) AS label
         FROM medical_conditions mc
         LEFT JOIN medical_conditions_lang mcl ON mcl.medical_condition_id = mc.medical_condition_id AND mcl.language_id = ?
         LEFT JOIN medical_conditions_lang mcl_es ON mcl_es.medical_condition_id = mc.medical_condition_id AND mcl_es.language_id = 1
         WHERE mc.status_id = 1
         ORDER BY mc.sort_order ASC, mc.medical_condition_id ASC`,
        [languageId]
    );

    const [elRows] = await promiseDb().query(
        `SELECT el.experience_level_id AS id, el.code, el.activity_multiplier AS activityMultiplier,
                COALESCE(ell.name, ell_es.name, el.code) AS name,
                COALESCE(ell.description, ell_es.description, el.code) AS label
         FROM experience_levels el
         LEFT JOIN experience_levels_lang ell ON ell.experience_level_id = el.experience_level_id AND ell.language_id = ?
         LEFT JOIN experience_levels_lang ell_es ON ell_es.experience_level_id = el.experience_level_id AND ell_es.language_id = 1
         WHERE el.status_id = 1
         ORDER BY el.sort_order ASC, el.experience_level_id ASC`,
        [languageId]
    );

    const [fgRows] = await promiseDb().query(
        `SELECT fg.fitness_goal_id AS id, fg.code,
                COALESCE(fgl.description, fgl_es.description, fg.code) AS label
         FROM fitness_goals fg
         LEFT JOIN fitness_goals_lang fgl ON fgl.fitness_goal_id = fg.fitness_goal_id AND fgl.language_id = ?
         LEFT JOIN fitness_goals_lang fgl_es ON fgl_es.fitness_goal_id = fg.fitness_goal_id AND fgl_es.language_id = 1
         WHERE fg.status_id = 1
         ORDER BY fg.sort_order ASC, fg.fitness_goal_id ASC`,
        [languageId]
    );

    const [hfRows] = await promiseDb().query(
        `SELECT hf.habit_frequency_id AS id, hf.code,
                COALESCE(hfl.description, hfl_es.description, hf.code) AS label
         FROM habit_frequencies hf
         LEFT JOIN habit_frequencies_lang hfl ON hfl.habit_frequency_id = hf.habit_frequency_id AND hfl.language_id = ?
         LEFT JOIN habit_frequencies_lang hfl_es ON hfl_es.habit_frequency_id = hf.habit_frequency_id AND hfl_es.language_id = 1
         WHERE hf.status_id = 1
         ORDER BY hf.sort_order ASC, hf.habit_frequency_id ASC`,
        [languageId]
    );

    return {
        languageId,
        medicalConditions: (mcRows || []).map(r => ({ id: Number(r.id), code: r.code, label: r.label })),
        experienceLevels: (elRows || []).map(r => ({
            id: Number(r.id),
            code: r.code,
            name: r.name,
            label: r.label,
            activityMultiplier: Number(r.activityMultiplier)
        })),
        fitnessGoals: (fgRows || []).map(r => ({ id: Number(r.id), code: r.code, label: r.label })),
        habitFrequencies: (hfRows || []).map(r => ({ id: Number(r.id), code: r.code, label: r.label }))
    };
};

const buildUserWhere = (rawId) => {
    const clean = String(rawId || '').trim();
    if (/^\d+$/.test(clean)) {
        return { clause: 'user_id = ?', params: [Number(clean)] };
    }
    return { clause: 'geek_user_id = ?', params: [clean] };
};

const formatFullName = (u) => {
    if (!u) return 'Usuario';
    const parts = [u.first_name, u.middle_name, u.last_name, u.second_last_name]
        .map(v => (v && String(v).trim() !== 'null' ? String(v).trim() : ''))
        .filter(Boolean);
    return parts.join(' ') || u.username || u.email || `Usuario #${u.user_id}`;
};

const resolveGymId = async (gymIdOrSlug) => {
    if (!gymIdOrSlug) return 1;
    const clean = String(gymIdOrSlug).trim();
    if (/^\d+$/.test(clean)) return Number(clean);
    const [rows] = await promiseDb().query(
        'SELECT gym_id FROM gyms WHERE slug = ? LIMIT 1',
        [clean]
    );
    return (rows && rows.length > 0) ? rows[0].gym_id : 1;
};

const resolveLocalUser = async (rawId) => {
    if (!rawId) return null;
    const filter = buildUserWhere(rawId);
    const [rows] = await promiseDb().query(
        `SELECT user_id, geek_user_id, email, username, first_name, middle_name, last_name, second_last_name,
                document_type_id, document_id, gender_id, blood_type_id,
                DATE_FORMAT(birthday, "%Y-%m-%d") AS birthday,
                DATE_FORMAT(joined_at, "%Y-%m-%d") AS joined_at,
                phone_number, country_phone_code, emergency_phone_number, country_emergency_phone_code,
                medical_condition, avatar, gym_role_id, status_id
         FROM users
         WHERE ${filter.clause}
         LIMIT 1`,
        filter.params
    );
    return (rows && rows.length > 0) ? rows[0] : null;
};

const getUserRoleIdsInGym = async (localUserId, gymId, fallbackRoleId = 3) => {
    const [byGym] = await promiseDb().query(
        'SELECT DISTINCT role_id FROM gym_user_roles WHERE user_id = ? AND gym_id = ? ORDER BY role_id ASC',
        [localUserId, gymId]
    );
    let roleIds = (byGym || []).map(r => Number(r.role_id)).filter(n => !isNaN(n) && n > 0);
    if (roleIds.length === 0) {
        const [anyGym] = await promiseDb().query(
            'SELECT DISTINCT role_id FROM gym_user_roles WHERE user_id = ? ORDER BY role_id ASC',
            [localUserId]
        );
        roleIds = (anyGym || []).map(r => Number(r.role_id)).filter(n => !isNaN(n) && n > 0);
    }
    if (roleIds.length === 0) {
        roleIds = [Number(fallbackRoleId) || 3];
    }
    return roleIds;
};

/**
 * Control estricto de privacidad y permisos:
 * - Admin (role 1): lectura y escritura total en su gimnasio.
 * - Entrenador (role 2): lectura y escritura si está asignado a cargo del cliente, o si el cliente aún no tiene entrenadores asignados.
 * - Cliente (solo role 3): solo lectura de su propia ficha (nunca escritura ni lectura de terceros).
 */
const verifyAccess = async ({ requesterId, targetUserId, gymId, requireWrite = false }) => {
    const requester = await resolveLocalUser(requesterId);
    if (!requester) {
        return { allowed: false, status: 401, message: 'Sesión no válida o usuario solicitante no encontrado.' };
    }

    const target = await resolveLocalUser(targetUserId || requester.user_id);
    if (!target) {
        return { allowed: false, status: 404, message: 'Cliente no encontrado.' };
    }

    const roleIds = await getUserRoleIdsInGym(requester.user_id, gymId, requester.gym_role_id);
    const isAdmin = roleIds.includes(1);
    const isTrainer = roleIds.includes(2);
    const isSelf = Number(requester.user_id) === Number(target.user_id);

    if (isAdmin) {
        return {
            allowed: true,
            canEdit: true,
            isAdmin: true,
            isTrainer,
            isClientOnly: false,
            isSelf,
            requester,
            target
        };
    }

    if (isTrainer) {
        if (isSelf) {
            return {
                allowed: true,
                canEdit: true,
                isAdmin: false,
                isTrainer: true,
                isClientOnly: false,
                isSelf: true,
                requester,
                target
            };
        }

        // Verificar entrenadores asignados al cliente
        const [assignedRows] = await promiseDb().query(
            'SELECT trainer_user_id FROM gym_client_trainers WHERE gym_id = ? AND client_user_id = ? AND status_id = 1',
            [gymId, target.user_id]
        );
        const assignedIds = (assignedRows || []).map(r => Number(r.trainer_user_id));

        // También verificar si este entrenador ya participó en alguna evaluación previa del cliente
        const [evalTrainerRows] = await promiseDb().query(
            `SELECT 1 AS found
             FROM physical_evaluations pe
             LEFT JOIN physical_evaluation_trainers pet ON pet.evaluation_id = pe.evaluation_id
             WHERE pe.gym_id = ? AND pe.user_id = ?
               AND (pe.created_by_user_id = ? OR pet.trainer_user_id = ?)
             LIMIT 1`,
            [gymId, target.user_id, requester.user_id, requester.user_id]
        );
        const hasEvalRelation = evalTrainerRows && evalTrainerRows.length > 0;

        const isAssignedTrainer = assignedIds.includes(Number(requester.user_id)) || hasEvalRelation;
        const clientHasNoTrainersYet = assignedIds.length === 0;

        if (isAssignedTrainer || clientHasNoTrainersYet) {
            return {
                allowed: true,
                canEdit: true,
                isAdmin: false,
                isTrainer: true,
                isClientOnly: false,
                isSelf: false,
                requester,
                target
            };
        }

        return {
            allowed: false,
            status: 403,
            message: 'Acceso restringido: esta ficha médica y física es privada y solo puede ser consultada por el cliente, administradores o sus entrenadores asignados.'
        };
    }

    // Cliente (sin rol 1 ni 2)
    if (requireWrite) {
        return {
            allowed: false,
            status: 403,
            message: 'Solo administradores y entrenadores pueden registrar o editar fichas y evaluaciones físicas.'
        };
    }

    if (!isSelf) {
        return {
            allowed: false,
            status: 403,
            message: 'No tienes permisos para ver la ficha física de otro usuario.'
        };
    }

    return {
        allowed: true,
        canEdit: false,
        isAdmin: false,
        isTrainer: false,
        isClientOnly: true,
        isSelf: true,
        requester,
        target
    };
};

const getGymTrainers = async (gymId) => {
    const [rows] = await promiseDb().query(
        `SELECT DISTINCT u.user_id, u.first_name, u.middle_name, u.last_name, u.second_last_name, u.username, u.email, u.avatar,
                GROUP_CONCAT(DISTINCT gur.role_id ORDER BY gur.role_id ASC SEPARATOR ',') AS role_ids
         FROM users u
         INNER JOIN gym_user_roles gur ON gur.user_id = u.user_id
         WHERE gur.gym_id = ? AND gur.role_id IN (1, 2) AND u.status_id = 1
         GROUP BY u.user_id
         ORDER BY u.first_name ASC, u.last_name ASC`,
        [gymId]
    );

    return (rows || []).map(r => {
        const rIds = String(r.role_ids || '').split(',').map(Number).filter(Boolean);
        return {
            userId: Number(r.user_id),
            name: formatFullName(r),
            email: r.email || '',
            roleLabel: rIds.includes(2) ? (rIds.includes(1) ? 'Admin / Entrenador' : 'Entrenador') : 'Administrador'
        };
    });
};

const assignClientTrainers = async (clientUserId, gymId, trainerIds = [], assignedByLocalId = null) => {
    const cleanIds = [...new Set((trainerIds || []).map(Number).filter(n => Number.isInteger(n) && n > 0))];

    if (cleanIds.length === 0) {
        await promiseDb().query(
            'UPDATE gym_client_trainers SET status_id = 2 WHERE gym_id = ? AND client_user_id = ?',
            [gymId, clientUserId]
        );
        return;
    }

    await promiseDb().query(
        'UPDATE gym_client_trainers SET status_id = 2 WHERE gym_id = ? AND client_user_id = ? AND trainer_user_id NOT IN (?)',
        [gymId, clientUserId, cleanIds]
    );

    for (let i = 0; i < cleanIds.length; i++) {
        const tId = cleanIds[i];
        const isPrimary = i === 0 ? 1 : 0;
        await promiseDb().query(
            `INSERT INTO gym_client_trainers (gym_id, client_user_id, trainer_user_id, assigned_by_user_id, is_primary, status_id)
             VALUES (?, ?, ?, ?, ?, 1)
             ON DUPLICATE KEY UPDATE status_id = 1, is_primary = VALUES(is_primary), assigned_by_user_id = COALESCE(VALUES(assigned_by_user_id), assigned_by_user_id)`,
            [gymId, clientUserId, tId, assignedByLocalId, isPrimary]
        );
    }
};

const getAssignedClientTrainers = async (clientUserId, gymId) => {
    const [rows] = await promiseDb().query(
        `SELECT gct.trainer_user_id, gct.is_primary, gct.created_at,
                u.first_name, u.middle_name, u.last_name, u.second_last_name, u.username, u.email
         FROM gym_client_trainers gct
         INNER JOIN users u ON u.user_id = gct.trainer_user_id
         WHERE gct.gym_id = ? AND gct.client_user_id = ? AND gct.status_id = 1
         ORDER BY gct.is_primary DESC, u.first_name ASC`,
        [gymId, clientUserId]
    );
    return (rows || []).map(r => ({
        userId: Number(r.trainer_user_id),
        name: formatFullName(r),
        email: r.email || '',
        isPrimary: Number(r.is_primary) === 1
    }));
};

const getClientOverview = async (targetUser, gymId, langId = 'esp') => {
    const geekSchema = process.env.DB_USER_GEEK_SCHEMA || 'geekst';
    const languageId = resolveLanguageId(langId);

    // Etiquetas legibles del cliente en el idioma solicitado
    let genderLabel = '';
    if (targetUser.gender_id) {
        const [gRows] = await promiseDb().query(
            `SELECT description FROM \`${geekSchema}\`.gender_types_lang WHERE gender_type_id = ? AND language_id = ? LIMIT 1`,
            [targetUser.gender_id, languageId]
        ).catch(() => [[]]);
        if (gRows && gRows.length > 0) genderLabel = gRows[0].description;
    }

    let bloodTypeLabel = '';
    if (targetUser.blood_type_id) {
        const [bRows] = await promiseDb().query(
            `SELECT description FROM \`${geekSchema}\`.blood_type WHERE blood_type_id = ? LIMIT 1`,
            [targetUser.blood_type_id]
        ).catch(() => [[]]);
        if (bRows && bRows.length > 0) bloodTypeLabel = bRows[0].description;
    }

    // 1. Ficha médica / anamnesis con etiquetas traducidas desde los catálogos *_lang
    const [hpRows] = await promiseDb().query(
        `SELECT hp.*,
                DATE_FORMAT(hp.medical_clearance_date, "%Y-%m-%d") AS medical_clearance_date_fmt,
                el.code AS experience_level_code,
                el.activity_multiplier AS experience_activity_multiplier,
                COALESCE(ell.name, ell_es.name) AS experience_level_name,
                COALESCE(ell.description, ell_es.description) AS experience_level_label,
                fg.code AS fitness_goal_code,
                COALESCE(fgl.description, fgl_es.description) AS fitness_goal_label,
                hfs.code AS smoking_code,
                COALESCE(hfsl.description, hfsl_es.description) AS smoking_label,
                hfa.code AS alcohol_code,
                COALESCE(hfal.description, hfal_es.description) AS alcohol_label,
                uc.first_name AS created_first, uc.last_name AS created_last, uc.username AS created_username,
                uu.first_name AS updated_first, uu.last_name AS updated_last, uu.username AS updated_username
         FROM user_health_profiles hp
         LEFT JOIN experience_levels el ON el.experience_level_id = hp.experience_level_id
         LEFT JOIN experience_levels_lang ell ON ell.experience_level_id = hp.experience_level_id AND ell.language_id = ?
         LEFT JOIN experience_levels_lang ell_es ON ell_es.experience_level_id = hp.experience_level_id AND ell_es.language_id = 1
         LEFT JOIN fitness_goals fg ON fg.fitness_goal_id = hp.fitness_goal_id
         LEFT JOIN fitness_goals_lang fgl ON fgl.fitness_goal_id = hp.fitness_goal_id AND fgl.language_id = ?
         LEFT JOIN fitness_goals_lang fgl_es ON fgl_es.fitness_goal_id = hp.fitness_goal_id AND fgl_es.language_id = 1
         LEFT JOIN habit_frequencies hfs ON hfs.habit_frequency_id = hp.smoking_frequency_id
         LEFT JOIN habit_frequencies_lang hfsl ON hfsl.habit_frequency_id = hp.smoking_frequency_id AND hfsl.language_id = ?
         LEFT JOIN habit_frequencies_lang hfsl_es ON hfsl_es.habit_frequency_id = hp.smoking_frequency_id AND hfsl_es.language_id = 1
         LEFT JOIN habit_frequencies hfa ON hfa.habit_frequency_id = hp.alcohol_frequency_id
         LEFT JOIN habit_frequencies_lang hfal ON hfal.habit_frequency_id = hp.alcohol_frequency_id AND hfal.language_id = ?
         LEFT JOIN habit_frequencies_lang hfal_es ON hfal_es.habit_frequency_id = hp.alcohol_frequency_id AND hfal_es.language_id = 1
         LEFT JOIN users uc ON uc.user_id = hp.created_by_user_id
         LEFT JOIN users uu ON uu.user_id = hp.updated_by_user_id
         WHERE hp.user_id = ? AND hp.gym_id = ?
         LIMIT 1`,
        [languageId, languageId, languageId, languageId, targetUser.user_id, gymId]
    );

    let healthProfile = null;
    if (hpRows && hpRows.length > 0) {
        const hp = hpRows[0];
        const [condRows] = await promiseDb().query(
            `SELECT mc.medical_condition_id AS id, mc.code,
                    COALESCE(mcl.description, mcl_es.description, mc.code) AS label
             FROM user_health_medical_conditions uhmc
             INNER JOIN medical_conditions mc ON mc.medical_condition_id = uhmc.medical_condition_id
             LEFT JOIN medical_conditions_lang mcl ON mcl.medical_condition_id = mc.medical_condition_id AND mcl.language_id = ?
             LEFT JOIN medical_conditions_lang mcl_es ON mcl_es.medical_condition_id = mc.medical_condition_id AND mcl_es.language_id = 1
             WHERE uhmc.health_profile_id = ?
             ORDER BY mc.sort_order ASC, mc.medical_condition_id ASC`,
            [languageId, hp.health_profile_id]
        );

        const medicalConditions = (condRows || []).map(r => ({
            id: Number(r.id),
            code: r.code,
            label: r.label
        }));

        healthProfile = {
            healthProfileId: Number(hp.health_profile_id),
            medicalConditionIds: medicalConditions.map(c => c.id),
            medicalConditions,
            medicalConditionsNotes: hp.medical_conditions_notes || '',
            injuriesSurgeries: hp.injuries_surgeries || '',
            experienceLevelId: hp.experience_level_id ? Number(hp.experience_level_id) : null,
            experienceLevelCode: hp.experience_level_code || '',
            experienceLevelName: hp.experience_level_name || '',
            experienceLevelLabel: hp.experience_level_label || '',
            activityMultiplier: hp.experience_activity_multiplier ? Number(hp.experience_activity_multiplier) : 1.375,
            fitnessGoalId: hp.fitness_goal_id ? Number(hp.fitness_goal_id) : null,
            fitnessGoalCode: hp.fitness_goal_code || '',
            fitnessGoalLabel: hp.fitness_goal_label || '',
            primaryGoal: hp.fitness_goal_label || '',
            sleepHoursAvg: hp.sleep_hours_avg !== null ? Number(hp.sleep_hours_avg) : null,
            smokingFrequencyId: hp.smoking_frequency_id ? Number(hp.smoking_frequency_id) : 1,
            smokingCode: hp.smoking_code || 'no',
            smokingLabel: hp.smoking_label || '',
            alcoholFrequencyId: hp.alcohol_frequency_id ? Number(hp.alcohol_frequency_id) : 1,
            alcoholCode: hp.alcohol_code || 'no',
            alcoholLabel: hp.alcohol_label || '',
            followsNutritionPlan: Number(hp.follows_nutrition_plan) === 1,
            nutritionPlanNotes: hp.nutrition_plan_notes || '',
            medicalClearance: Number(hp.medical_clearance) === 1,
            medicalCertificateFile: hp.medical_certificate_file || null,
            medicalCertificateOriginalName: hp.medical_certificate_original_name || null,
            medicalClearanceDate: hp.medical_clearance_date_fmt || '',
            createdByUserId: hp.created_by_user_id ? Number(hp.created_by_user_id) : null,
            createdByName: hp.created_by_user_id ? ([hp.created_first, hp.created_last].filter(Boolean).join(' ') || hp.created_username || `Usuario #${hp.created_by_user_id}`) : null,
            updatedByUserId: hp.updated_by_user_id ? Number(hp.updated_by_user_id) : null,
            updatedByName: hp.updated_by_user_id ? ([hp.updated_first, hp.updated_last].filter(Boolean).join(' ') || hp.updated_username || `Usuario #${hp.updated_by_user_id}`) : null,
            createdAt: hp.created_at,
            updatedAt: hp.updated_at
        };
    }

    // 2. Entrenadores asignados a cargo del cliente
    const assignedTrainers = await getAssignedClientTrainers(targetUser.user_id, gymId);

    // 3. Evaluaciones físicas (más reciente primero)
    const [evalRows] = await promiseDb().query(
        `SELECT pe.*,
                DATE_FORMAT(pe.evaluation_date, "%Y-%m-%d") AS evaluation_date_fmt,
                uc.first_name AS created_first, uc.last_name AS created_last, uc.username AS created_username,
                uu.first_name AS updated_first, uu.last_name AS updated_last, uu.username AS updated_username
         FROM physical_evaluations pe
         LEFT JOIN users uc ON uc.user_id = pe.created_by_user_id
         LEFT JOIN users uu ON uu.user_id = pe.updated_by_user_id
         WHERE pe.user_id = ? AND pe.gym_id = ?
         ORDER BY pe.evaluation_date DESC, pe.evaluation_id DESC`,
        [targetUser.user_id, gymId]
    );

    const evalIds = (evalRows || []).map(e => e.evaluation_id);
    const trainersByEval = {};
    if (evalIds.length > 0) {
        const [petRows] = await promiseDb().query(
            `SELECT pet.evaluation_id, pet.trainer_user_id,
                    u.first_name, u.middle_name, u.last_name, u.second_last_name, u.username, u.email
             FROM physical_evaluation_trainers pet
             INNER JOIN users u ON u.user_id = pet.trainer_user_id
             WHERE pet.evaluation_id IN (?)
             ORDER BY u.first_name ASC`,
            [evalIds]
        );
        for (const r of (petRows || [])) {
            const eId = Number(r.evaluation_id);
            if (!trainersByEval[eId]) trainersByEval[eId] = [];
            trainersByEval[eId].push({
                userId: Number(r.trainer_user_id),
                name: formatFullName(r),
                email: r.email || ''
            });
        }
    }

    // Mapear evaluaciones y calcular deltas vs. evaluación anterior (cronológicamente)
    const evaluations = (evalRows || []).map((row, idx, arr) => {
        const prev = arr[idx + 1] || null; // arr está ordenado DESC
        const diff = (currVal, prevVal, dec = 2) => {
            if (currVal === null || currVal === undefined || prevVal === null || prevVal === undefined) return null;
            return round(Number(currVal) - Number(prevVal), dec);
        };

        return {
            evaluationId: Number(row.evaluation_id),
            userId: Number(row.user_id),
            gymId: Number(row.gym_id),
            evaluationDate: row.evaluation_date_fmt,
            goalNotes: row.goal_notes || '',
            trainerNotes: row.trainer_notes || '',

            // Básicos
            weightKg: row.weight_kg !== null ? Number(row.weight_kg) : null,
            heightCm: row.height_cm !== null ? Number(row.height_cm) : null,

            // Perímetros
            neckCm: row.neck_cm !== null ? Number(row.neck_cm) : null,
            shouldersCm: row.shoulders_cm !== null ? Number(row.shoulders_cm) : null,
            chestCm: row.chest_cm !== null ? Number(row.chest_cm) : null,
            waistCm: row.waist_cm !== null ? Number(row.waist_cm) : null,
            abdomenCm: row.abdomen_cm !== null ? Number(row.abdomen_cm) : null,
            hipCm: row.hip_cm !== null ? Number(row.hip_cm) : null,
            armRelaxedLeftCm: row.arm_relaxed_left_cm !== null ? Number(row.arm_relaxed_left_cm) : null,
            armRelaxedRightCm: row.arm_relaxed_right_cm !== null ? Number(row.arm_relaxed_right_cm) : null,
            armFlexedLeftCm: row.arm_flexed_left_cm !== null ? Number(row.arm_flexed_left_cm) : null,
            armFlexedRightCm: row.arm_flexed_right_cm !== null ? Number(row.arm_flexed_right_cm) : null,
            forearmLeftCm: row.forearm_left_cm !== null ? Number(row.forearm_left_cm) : null,
            forearmRightCm: row.forearm_right_cm !== null ? Number(row.forearm_right_cm) : null,
            thighLeftCm: row.thigh_left_cm !== null ? Number(row.thigh_left_cm) : null,
            thighRightCm: row.thigh_right_cm !== null ? Number(row.thigh_right_cm) : null,
            calfLeftCm: row.calf_left_cm !== null ? Number(row.calf_left_cm) : null,
            calfRightCm: row.calf_right_cm !== null ? Number(row.calf_right_cm) : null,

            // Pliegues
            skinfoldTricepsMm: row.skinfold_triceps_mm !== null ? Number(row.skinfold_triceps_mm) : null,
            skinfoldBicepsMm: row.skinfold_biceps_mm !== null ? Number(row.skinfold_biceps_mm) : null,
            skinfoldSubscapularMm: row.skinfold_subscapular_mm !== null ? Number(row.skinfold_subscapular_mm) : null,
            skinfoldChestMm: row.skinfold_chest_mm !== null ? Number(row.skinfold_chest_mm) : null,
            skinfoldMidaxillaryMm: row.skinfold_midaxillary_mm !== null ? Number(row.skinfold_midaxillary_mm) : null,
            skinfoldSuprailiacMm: row.skinfold_suprailiac_mm !== null ? Number(row.skinfold_suprailiac_mm) : null,
            skinfoldAbdominalMm: row.skinfold_abdominal_mm !== null ? Number(row.skinfold_abdominal_mm) : null,
            skinfoldThighMm: row.skinfold_thigh_mm !== null ? Number(row.skinfold_thigh_mm) : null,
            skinfoldCalfMm: row.skinfold_calf_mm !== null ? Number(row.skinfold_calf_mm) : null,

            // Signos vitales & Pruebas físicas
            restingHeartRate: row.resting_heart_rate !== null ? Number(row.resting_heart_rate) : null,
            bloodPressureSystolic: row.blood_pressure_systolic !== null ? Number(row.blood_pressure_systolic) : null,
            bloodPressureDiastolic: row.blood_pressure_diastolic !== null ? Number(row.blood_pressure_diastolic) : null,
            testPushupsReps: row.test_pushups_reps !== null ? Number(row.test_pushups_reps) : null,
            testSitupsReps: row.test_situps_reps !== null ? Number(row.test_situps_reps) : null,
            testSquatsReps: row.test_squats_reps !== null ? Number(row.test_squats_reps) : null,
            testPlankSeconds: row.test_plank_seconds !== null ? Number(row.test_plank_seconds) : null,
            testFlexibilityCm: row.test_flexibility_cm !== null ? Number(row.test_flexibility_cm) : null,
            testCardioNotes: row.test_cardio_notes || '',

            // Calculados
            bmi: row.bmi !== null ? Number(row.bmi) : null,
            bmiCategory: row.bmi_category || null,
            waistHipRatio: row.waist_hip_ratio !== null ? Number(row.waist_hip_ratio) : null,
            waistHipRisk: row.waist_hip_risk || null,
            waistHeightRatio: row.waist_height_ratio !== null ? Number(row.waist_height_ratio) : null,
            skinfoldsSumMm: row.skinfolds_sum_mm !== null ? Number(row.skinfolds_sum_mm) : null,
            bodyDensity: row.body_density !== null ? Number(row.body_density) : null,
            bodyFatPercentage: row.body_fat_percentage !== null ? Number(row.body_fat_percentage) : null,
            bodyFatMethod: row.body_fat_method || null,
            fatMassKg: row.fat_mass_kg !== null ? Number(row.fat_mass_kg) : null,
            leanMassKg: row.lean_mass_kg !== null ? Number(row.lean_mass_kg) : null,
            bmrKcal: row.bmr_kcal !== null ? Number(row.bmr_kcal) : null,
            tdeeKcal: row.tdee_kcal !== null ? Number(row.tdee_kcal) : null,

            // Fotos
            photoFront: row.photo_front || null,
            photoSide: row.photo_side || null,
            photoBack: row.photo_back || null,

            // Auditoría y entrenadores a cargo
            createdByUserId: Number(row.created_by_user_id),
            createdByName: [row.created_first, row.created_last].filter(Boolean).join(' ') || row.created_username || `Usuario #${row.created_by_user_id}`,
            updatedByUserId: row.updated_by_user_id ? Number(row.updated_by_user_id) : null,
            updatedByName: row.updated_by_user_id ? ([row.updated_first, row.updated_last].filter(Boolean).join(' ') || row.updated_username || `Usuario #${row.updated_by_user_id}`) : null,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
            trainersInCharge: trainersByEval[Number(row.evaluation_id)] || [],

            // Variaciones respecto a la evaluación anterior
            deltas: prev ? {
                weightKg: diff(row.weight_kg, prev.weight_kg, 2),
                bmi: diff(row.bmi, prev.bmi, 2),
                bodyFatPercentage: diff(row.body_fat_percentage, prev.body_fat_percentage, 2),
                leanMassKg: diff(row.lean_mass_kg, prev.lean_mass_kg, 2),
                fatMassKg: diff(row.fat_mass_kg, prev.fat_mass_kg, 2),
                waistCm: diff(row.waist_cm, prev.waist_cm, 2),
                hipCm: diff(row.hip_cm, prev.hip_cm, 2),
                chestCm: diff(row.chest_cm, prev.chest_cm, 2),
                skinfoldsSumMm: diff(row.skinfolds_sum_mm, prev.skinfolds_sum_mm, 2)
            } : null
        };
    });

    const clientInfo = {
        userId: Number(targetUser.user_id),
        geekUserId: targetUser.geek_user_id || '',
        fullName: formatFullName(targetUser),
        email: targetUser.email || '',
        documentId: targetUser.document_id || '',
        genderId: targetUser.gender_id ? Number(targetUser.gender_id) : null,
        genderLabel: genderLabel || (Number(targetUser.gender_id) === 2 ? 'Hombre' : (Number(targetUser.gender_id) === 1 ? 'Mujer' : '')),
        bloodTypeLabel,
        birthday: targetUser.birthday || null,
        age: calculateAge(targetUser.birthday),
        joinedAt: targetUser.joined_at || null,
        medicalCondition: targetUser.medical_condition || '',
        avatar: targetUser.avatar || null
    };

    return {
        client: clientInfo,
        healthProfile,
        assignedTrainers,
        evaluations
    };
};

const upsertHealthProfile = async ({ targetUser, gymId, requesterLocalId, data, certificateFile = null, certificateOriginalName = null, removeCertificate = false }) => {
    const conditionIds = parseIdList(data.medicalConditionIds ?? data.medicalConditions);

    const toNullableInt = (v) => {
        if (v === null || v === undefined || v === '') return null;
        const n = Number(v);
        return Number.isInteger(n) && n > 0 ? n : null;
    };

    const experienceLevelId = toNullableInt(data.experienceLevelId);
    const fitnessGoalId = toNullableInt(data.fitnessGoalId);
    const smokingFrequencyId = toNullableInt(data.smokingFrequencyId) || 1;
    const alcoholFrequencyId = toNullableInt(data.alcoholFrequencyId) || 1;
    const sleepHoursAvg = toNum(data.sleepHoursAvg);
    const followsNutritionPlan = (data.followsNutritionPlan === true || data.followsNutritionPlan === 'true' || Number(data.followsNutritionPlan) === 1) ? 1 : 0;
    const medicalClearance = (data.medicalClearance === true || data.medicalClearance === 'true' || Number(data.medicalClearance) === 1) ? 1 : 0;
    const medicalClearanceDate = data.medicalClearanceDate && String(data.medicalClearanceDate).trim() ? String(data.medicalClearanceDate).trim() : null;

    const [existing] = await promiseDb().query(
        'SELECT health_profile_id, medical_certificate_file, medical_certificate_original_name FROM user_health_profiles WHERE user_id = ? AND gym_id = ? LIMIT 1',
        [targetUser.user_id, gymId]
    );

    const finalCertFile = removeCertificate
        ? null
        : (certificateFile || (existing && existing[0] ? existing[0].medical_certificate_file : null));
    const finalCertName = removeCertificate
        ? null
        : (certificateOriginalName || (existing && existing[0] ? existing[0].medical_certificate_original_name : null));

    let healthProfileId = null;
    if (existing && existing.length > 0) {
        healthProfileId = existing[0].health_profile_id;
        await promiseDb().query(
            `UPDATE user_health_profiles SET
                medical_conditions_notes = ?,
                injuries_surgeries = ?,
                experience_level_id = ?,
                fitness_goal_id = ?,
                sleep_hours_avg = ?,
                smoking_frequency_id = ?,
                alcohol_frequency_id = ?,
                follows_nutrition_plan = ?,
                nutrition_plan_notes = ?,
                medical_clearance = ?,
                medical_certificate_file = ?,
                medical_certificate_original_name = ?,
                medical_clearance_date = ?,
                updated_by_user_id = ?
             WHERE health_profile_id = ?`,
            [
                data.medicalConditionsNotes || null,
                data.injuriesSurgeries || null,
                experienceLevelId,
                fitnessGoalId,
                sleepHoursAvg,
                smokingFrequencyId,
                alcoholFrequencyId,
                followsNutritionPlan,
                data.nutritionPlanNotes || null,
                medicalClearance,
                finalCertFile,
                finalCertName,
                medicalClearanceDate,
                requesterLocalId,
                healthProfileId
            ]
        );
    } else {
        const [ins] = await promiseDb().query(
            `INSERT INTO user_health_profiles (
                user_id, gym_id, medical_conditions_notes,
                injuries_surgeries, experience_level_id, fitness_goal_id, sleep_hours_avg,
                smoking_frequency_id, alcohol_frequency_id, follows_nutrition_plan, nutrition_plan_notes,
                medical_clearance, medical_certificate_file, medical_certificate_original_name,
                medical_clearance_date, created_by_user_id, updated_by_user_id
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                targetUser.user_id, gymId, data.medicalConditionsNotes || null,
                data.injuriesSurgeries || null, experienceLevelId, fitnessGoalId, sleepHoursAvg,
                smokingFrequencyId, alcoholFrequencyId, followsNutritionPlan, data.nutritionPlanNotes || null,
                medicalClearance, finalCertFile, finalCertName,
                medicalClearanceDate, requesterLocalId, requesterLocalId
            ]
        );
        healthProfileId = ins.insertId;
    }

    // Sincronizar condiciones médicas seleccionadas en tabla pivote normalizada
    if (healthProfileId) {
        await promiseDb().query('DELETE FROM user_health_medical_conditions WHERE health_profile_id = ?', [healthProfileId]);
        for (const cId of conditionIds) {
            await promiseDb().query(
                'INSERT IGNORE INTO user_health_medical_conditions (health_profile_id, medical_condition_id) VALUES (?, ?)',
                [healthProfileId, cId]
            );
        }
    }

    // Actualizar entrenadores asignados si fueron enviados
    if (data.assignedTrainerIds !== undefined) {
        const parsedTrainerIds = parseIdList(data.assignedTrainerIds);
        await assignClientTrainers(targetUser.user_id, gymId, parsedTrainerIds, requesterLocalId);
    }

    return existing && existing[0] ? existing[0].medical_certificate_file : null;
};

const parseEvaluationPayload = (payload = {}) => ({
    evaluation_date: (payload.evaluationDate || payload.evaluation_date || new Date().toISOString().slice(0, 10)).slice(0, 10),
    goal_notes: payload.goalNotes ?? payload.goal_notes ?? null,
    trainer_notes: payload.trainerNotes ?? payload.trainer_notes ?? null,

    weight_kg: toNum(payload.weightKg ?? payload.weight_kg),
    height_cm: toNum(payload.heightCm ?? payload.height_cm),

    neck_cm: toNum(payload.neckCm ?? payload.neck_cm),
    shoulders_cm: toNum(payload.shouldersCm ?? payload.shoulders_cm),
    chest_cm: toNum(payload.chestCm ?? payload.chest_cm),
    waist_cm: toNum(payload.waistCm ?? payload.waist_cm),
    abdomen_cm: toNum(payload.abdomenCm ?? payload.abdomen_cm),
    hip_cm: toNum(payload.hipCm ?? payload.hip_cm),
    arm_relaxed_left_cm: toNum(payload.armRelaxedLeftCm ?? payload.arm_relaxed_left_cm),
    arm_relaxed_right_cm: toNum(payload.armRelaxedRightCm ?? payload.arm_relaxed_right_cm),
    arm_flexed_left_cm: toNum(payload.armFlexedLeftCm ?? payload.arm_flexed_left_cm),
    arm_flexed_right_cm: toNum(payload.armFlexedRightCm ?? payload.arm_flexed_right_cm),
    forearm_left_cm: toNum(payload.forearmLeftCm ?? payload.forearm_left_cm),
    forearm_right_cm: toNum(payload.forearmRightCm ?? payload.forearm_right_cm),
    thigh_left_cm: toNum(payload.thighLeftCm ?? payload.thigh_left_cm),
    thigh_right_cm: toNum(payload.thighRightCm ?? payload.thigh_right_cm),
    calf_left_cm: toNum(payload.calfLeftCm ?? payload.calf_left_cm),
    calf_right_cm: toNum(payload.calfRightCm ?? payload.calf_right_cm),

    skinfold_triceps_mm: toNum(payload.skinfoldTricepsMm ?? payload.skinfold_triceps_mm),
    skinfold_biceps_mm: toNum(payload.skinfoldBicepsMm ?? payload.skinfold_biceps_mm),
    skinfold_subscapular_mm: toNum(payload.skinfoldSubscapularMm ?? payload.skinfold_subscapular_mm),
    skinfold_chest_mm: toNum(payload.skinfoldChestMm ?? payload.skinfold_chest_mm),
    skinfold_midaxillary_mm: toNum(payload.skinfoldMidaxillaryMm ?? payload.skinfold_midaxillary_mm),
    skinfold_suprailiac_mm: toNum(payload.skinfoldSuprailiacMm ?? payload.skinfold_suprailiac_mm),
    skinfold_abdominal_mm: toNum(payload.skinfoldAbdominalMm ?? payload.skinfold_abdominal_mm),
    skinfold_thigh_mm: toNum(payload.skinfoldThighMm ?? payload.skinfold_thigh_mm),
    skinfold_calf_mm: toNum(payload.skinfoldCalfMm ?? payload.skinfold_calf_mm),

    resting_heart_rate: toNum(payload.restingHeartRate ?? payload.resting_heart_rate),
    blood_pressure_systolic: toNum(payload.bloodPressureSystolic ?? payload.blood_pressure_systolic),
    blood_pressure_diastolic: toNum(payload.bloodPressureDiastolic ?? payload.blood_pressure_diastolic),
    test_pushups_reps: toNonNegNum(payload.testPushupsReps ?? payload.test_pushups_reps),
    test_situps_reps: toNonNegNum(payload.testSitupsReps ?? payload.test_situps_reps),
    test_squats_reps: toNonNegNum(payload.testSquatsReps ?? payload.test_squats_reps),
    test_plank_seconds: toNonNegNum(payload.testPlankSeconds ?? payload.test_plank_seconds),
    test_flexibility_cm: (payload.testFlexibilityCm !== '' && payload.testFlexibilityCm !== null && payload.testFlexibilityCm !== undefined && Number.isFinite(Number(payload.testFlexibilityCm)))
        ? Number(payload.testFlexibilityCm)
        : null,
    test_cardio_notes: payload.testCardioNotes ?? payload.test_cardio_notes ?? null
});

const parseIdList = (raw) => {
    if (!raw) return [];
    let arr = raw;
    if (typeof raw === 'string') {
        try {
            arr = JSON.parse(raw);
        } catch (e) {
            arr = raw.split(',');
        }
    }
    if (!Array.isArray(arr)) return [];
    return [...new Set(arr.map(Number).filter(n => Number.isInteger(n) && n > 0))];
};

const syncEvaluationTrainers = async (evaluationId, trainerIds = []) => {
    await promiseDb().query('DELETE FROM physical_evaluation_trainers WHERE evaluation_id = ?', [evaluationId]);
    for (const tId of trainerIds) {
        await promiseDb().query(
            'INSERT IGNORE INTO physical_evaluation_trainers (evaluation_id, trainer_user_id) VALUES (?, ?)',
            [evaluationId, tId]
        );
    }
};

const createEvaluation = async ({ targetUser, gymId, requesterLocalId, payload, photos = {} }) => {
    const fields = parseEvaluationPayload(payload);

    // Buscar nivel de experiencia para TDEE
    // Buscar multiplicador de actividad desde experience_levels en BD para TDEE
    const [hpRows] = await promiseDb().query(
        `SELECT el.code AS experience_level, el.activity_multiplier
         FROM user_health_profiles hp
         LEFT JOIN experience_levels el ON el.experience_level_id = hp.experience_level_id
         WHERE hp.user_id = ? AND hp.gym_id = ?
         LIMIT 1`,
        [targetUser.user_id, gymId]
    );
    const experienceLevel = (hpRows && hpRows[0]?.experience_level) || 'beginner';
    const activityMultiplier = (hpRows && hpRows[0]?.activity_multiplier) ? Number(hpRows[0].activity_multiplier) : null;
    const ageAtEval = calculateAge(targetUser.birthday, fields.evaluation_date);
    const computed = calculateAnthropometry(fields, {
        age: ageAtEval,
        genderId: targetUser.gender_id,
        experienceLevel,
        activityMultiplier
    });

    const fullRow = {
        user_id: targetUser.user_id,
        gym_id: gymId,
        ...fields,
        ...computed,
        photo_front: photos.photoFront || null,
        photo_side: photos.photoSide || null,
        photo_back: photos.photoBack || null,
        created_by_user_id: requesterLocalId,
        updated_by_user_id: requesterLocalId
    };

    const cols = Object.keys(fullRow);
    const placeholders = cols.map(() => '?').join(', ');
    const values = cols.map(k => fullRow[k]);

    const [insertRes] = await promiseDb().query(
        `INSERT INTO physical_evaluations (${cols.join(', ')}) VALUES (${placeholders})`,
        values
    );
    const evaluationId = insertRes.insertId;

    // Entrenadores a cargo de la evaluación
    let trainerIds = parseIdList(payload.trainerIds);
    if (trainerIds.length === 0) {
        const assigned = await getAssignedClientTrainers(targetUser.user_id, gymId);
        if (assigned.length > 0) {
            trainerIds = assigned.map(t => t.userId);
        } else {
            trainerIds = [Number(requesterLocalId)];
        }
    }
    await syncEvaluationTrainers(evaluationId, trainerIds);

    // Asegurar que los entrenadores a cargo también queden asociados al cliente si aún no tiene ninguno o se solicitó sincronizar
    const currentAssigned = await getAssignedClientTrainers(targetUser.user_id, gymId);
    if (currentAssigned.length === 0 || payload.syncClientTrainers === true || payload.syncClientTrainers === 'true') {
        await assignClientTrainers(targetUser.user_id, gymId, trainerIds, requesterLocalId);
    }

    return evaluationId;
};

const updateEvaluation = async ({ evaluationId, targetUser, gymId, requesterLocalId, payload, photos = {}, removePhotos = {} }) => {
    const [existingRows] = await promiseDb().query(
        'SELECT * FROM physical_evaluations WHERE evaluation_id = ? AND user_id = ? AND gym_id = ? LIMIT 1',
        [evaluationId, targetUser.user_id, gymId]
    );
    if (!existingRows || existingRows.length === 0) {
        throw new Error('Evaluación física no encontrada.');
    }
    const existing = existingRows[0];

    const fields = parseEvaluationPayload(payload);

    // Buscar multiplicador de actividad desde experience_levels en BD para TDEE
    const [hpRows] = await promiseDb().query(
        `SELECT el.code AS experience_level, el.activity_multiplier
         FROM user_health_profiles hp
         LEFT JOIN experience_levels el ON el.experience_level_id = hp.experience_level_id
         WHERE hp.user_id = ? AND hp.gym_id = ?
         LIMIT 1`,
        [targetUser.user_id, gymId]
    );
    const experienceLevel = (hpRows && hpRows[0]?.experience_level) || 'beginner';
    const activityMultiplier = (hpRows && hpRows[0]?.activity_multiplier) ? Number(hpRows[0].activity_multiplier) : null;
    const ageAtEval = calculateAge(targetUser.birthday, fields.evaluation_date);
    const computed = calculateAnthropometry(fields, {
        age: ageAtEval,
        genderId: targetUser.gender_id,
        experienceLevel,
        activityMultiplier
    });

    const finalFront = removePhotos.front ? null : (photos.photoFront || existing.photo_front);
    const finalSide = removePhotos.side ? null : (photos.photoSide || existing.photo_side);
    const finalBack = removePhotos.back ? null : (photos.photoBack || existing.photo_back);

    const updateData = {
        ...fields,
        ...computed,
        photo_front: finalFront,
        photo_side: finalSide,
        photo_back: finalBack,
        updated_by_user_id: requesterLocalId
    };

    const setClauses = Object.keys(updateData).map(k => `${k} = ?`).join(', ');
    const values = [...Object.values(updateData), evaluationId];

    await promiseDb().query(
        `UPDATE physical_evaluations SET ${setClauses} WHERE evaluation_id = ?`,
        values
    );

    if (payload.trainerIds !== undefined) {
        const trainerIds = parseIdList(payload.trainerIds);
        await syncEvaluationTrainers(evaluationId, trainerIds);
        if (payload.syncClientTrainers === true || payload.syncClientTrainers === 'true') {
            await assignClientTrainers(targetUser.user_id, gymId, trainerIds, requesterLocalId);
        }
    }

    return existing;
};

const deleteEvaluation = async ({ evaluationId, targetUser, gymId }) => {
    const [existingRows] = await promiseDb().query(
        'SELECT evaluation_id, photo_front, photo_side, photo_back FROM physical_evaluations WHERE evaluation_id = ? AND user_id = ? AND gym_id = ? LIMIT 1',
        [evaluationId, targetUser.user_id, gymId]
    );
    if (!existingRows || existingRows.length === 0) {
        throw new Error('Evaluación no encontrada.');
    }
    await promiseDb().query('DELETE FROM physical_evaluation_trainers WHERE evaluation_id = ?', [evaluationId]);
    await promiseDb().query('DELETE FROM physical_evaluations WHERE evaluation_id = ?', [evaluationId]);
    return existingRows[0];
};

module.exports = {
    resolveLanguageId,
    getEvaluationCatalogs,
    resolveGymId,
    resolveLocalUser,
    verifyAccess,
    getGymTrainers,
    assignClientTrainers,
    getClientOverview,
    upsertHealthProfile,
    createEvaluation,
    updateEvaluation,
    deleteEvaluation
};
