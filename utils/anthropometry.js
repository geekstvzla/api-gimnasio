/**
 * Motor de cálculos antropométricos y de evaluación física.
 * Género en geekst.gender_types_lang: 1 = Mujer, 2 = Hombre.
 */

const toNum = (val) => {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? n : null;
};

const toNonNegNum = (val) => {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? n : null;
};

const round = (val, decimals = 2) => {
    if (val === null || val === undefined || !Number.isFinite(val)) return null;
    const factor = Math.pow(10, decimals);
    return Math.round(val * factor) / factor;
};

const calculateAge = (birthday, referenceDate = null) => {
    if (!birthday) return null;
    const raw = String(birthday).trim();
    const datePart = raw.includes('T') ? raw.split('T')[0] : raw;
    const parts = datePart.split('-');
    if (parts.length !== 3) return null;
    const birth = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (isNaN(birth.getTime())) return null;

    let ref = new Date();
    if (referenceDate) {
        const refPart = String(referenceDate).includes('T') ? String(referenceDate).split('T')[0] : String(referenceDate);
        const rParts = refPart.split('-');
        if (rParts.length === 3) {
            const parsedRef = new Date(Number(rParts[0]), Number(rParts[1]) - 1, Number(rParts[2]));
            if (!isNaN(parsedRef.getTime())) ref = parsedRef;
        }
    }

    let age = ref.getFullYear() - birth.getFullYear();
    const m = ref.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && ref.getDate() < birth.getDate())) {
        age--;
    }
    return age >= 0 && age <= 120 ? age : null;
};

const getBmiCategory = (bmi) => {
    if (bmi === null || bmi === undefined) return null;
    if (bmi < 18.5) return 'Bajo peso';
    if (bmi < 25) return 'Peso normal';
    if (bmi < 30) return 'Sobrepeso';
    if (bmi < 35) return 'Obesidad Grado I';
    if (bmi < 40) return 'Obesidad Grado II';
    return 'Obesidad Grado III';
};

const getWhRisk = (whr, isMale) => {
    if (whr === null || whr === undefined) return null;
    if (isMale) {
        if (whr < 0.90) return 'Riesgo bajo';
        if (whr < 1.00) return 'Riesgo moderado';
        return 'Riesgo alto';
    } else {
        if (whr < 0.80) return 'Riesgo bajo';
        if (whr < 0.85) return 'Riesgo moderado';
        return 'Riesgo alto';
    }
};

const ACTIVITY_MULTIPLIERS = {
    sedentary: 1.2,
    beginner: 1.375,
    intermediate: 1.55,
    advanced: 1.725
};

/**
 * Calcula todos los indicadores derivados a partir de los valores manuales.
 * @param {object} data Medidas ingresadas (snake_case o camelCase)
 * @param {object} meta { age, genderId, experienceLevel }
 */
const calculateAnthropometry = (data = {}, meta = {}) => {
    const weight = toNum(data.weight_kg ?? data.weightKg);
    const heightCm = toNum(data.height_cm ?? data.heightCm);
    const neck = toNum(data.neck_cm ?? data.neckCm);
    const waist = toNum(data.waist_cm ?? data.waistCm);
    const hip = toNum(data.hip_cm ?? data.hipCm);

    const sfTriceps = toNum(data.skinfold_triceps_mm ?? data.skinfoldTricepsMm);
    const sfBiceps = toNum(data.skinfold_biceps_mm ?? data.skinfoldBicepsMm);
    const sfSubscapular = toNum(data.skinfold_subscapular_mm ?? data.skinfoldSubscapularMm);
    const sfChest = toNum(data.skinfold_chest_mm ?? data.skinfoldChestMm);
    const sfMidaxillary = toNum(data.skinfold_midaxillary_mm ?? data.skinfoldMidaxillaryMm);
    const sfSuprailiac = toNum(data.skinfold_suprailiac_mm ?? data.skinfoldSuprailiacMm);
    const sfAbdominal = toNum(data.skinfold_abdominal_mm ?? data.skinfoldAbdominalMm);
    const sfThigh = toNum(data.skinfold_thigh_mm ?? data.skinfoldThighMm);
    const sfCalf = toNum(data.skinfold_calf_mm ?? data.skinfoldCalfMm);

    // En geekst.gender_types_lang: 1 = Mujer, 2 = Hombre
    const genderId = Number(meta.genderId);
    const isMale = genderId === 2;
    const isFemale = genderId === 1;
    const age = meta.age !== undefined && meta.age !== null ? Number(meta.age) : null;
    const expLevel = meta.experienceLevel || 'beginner';

    // 1. IMC
    let bmi = null;
    let bmiCategory = null;
    if (weight && heightCm) {
        const heightM = heightCm / 100;
        bmi = round(weight / (heightM * heightM), 2);
        bmiCategory = getBmiCategory(bmi);
    }

    // 2. Relación Cintura-Cadera (ICC)
    let waistHipRatio = null;
    let waistHipRisk = null;
    if (waist && hip) {
        waistHipRatio = round(waist / hip, 3);
        if (isMale || isFemale) {
            waistHipRisk = getWhRisk(waistHipRatio, isMale);
        }
    }

    // 3. Relación Cintura-Estatura (ICE)
    let waistHeightRatio = null;
    if (waist && heightCm) {
        waistHeightRatio = round(waist / heightCm, 3);
    }

    // 4. Suma total de pliegues ingresados
    const allSkinfolds = [
        sfTriceps, sfBiceps, sfSubscapular, sfChest, sfMidaxillary,
        sfSuprailiac, sfAbdominal, sfThigh, sfCalf
    ].filter(v => v !== null);
    const skinfoldsSumMm = allSkinfolds.length > 0
        ? round(allSkinfolds.reduce((acc, v) => acc + v, 0), 2)
        : null;

    // 5. Densidad corporal y % de Grasa Corporal (prioridad: JP7 -> JP3 -> U.S. Navy)
    let bodyDensity = null;
    let bodyFatPercentage = null;
    let bodyFatMethod = null;

    const hasJP7 = sfChest && sfMidaxillary && sfTriceps && sfSubscapular && sfAbdominal && sfSuprailiac && sfThigh;
    const hasJP3Male = sfChest && sfAbdominal && sfThigh;
    const hasJP3Female = sfTriceps && sfSuprailiac && sfThigh;

    if (hasJP7 && age !== null && (isMale || isFemale)) {
        const s7 = sfChest + sfMidaxillary + sfTriceps + sfSubscapular + sfAbdominal + sfSuprailiac + sfThigh;
        if (isMale) {
            bodyDensity = 1.112 - (0.00043499 * s7) + (0.00000055 * s7 * s7) - (0.00028826 * age);
        } else {
            bodyDensity = 1.097 - (0.00046971 * s7) + (0.00000056 * s7 * s7) - (0.00012828 * age);
        }
        if (bodyDensity > 0.9 && bodyDensity < 1.2) {
            bodyFatPercentage = (495 / bodyDensity) - 450;
            bodyFatMethod = 'Jackson-Pollock 7 pliegues (Siri)';
        }
    } else if (isMale && hasJP3Male && age !== null) {
        const s3 = sfChest + sfAbdominal + sfThigh;
        bodyDensity = 1.10938 - (0.0008267 * s3) + (0.0000016 * s3 * s3) - (0.0002574 * age);
        if (bodyDensity > 0.9 && bodyDensity < 1.2) {
            bodyFatPercentage = (495 / bodyDensity) - 450;
            bodyFatMethod = 'Jackson-Pollock 3 pliegues (Siri)';
        }
    } else if (isFemale && hasJP3Female && age !== null) {
        const s3 = sfTriceps + sfSuprailiac + sfThigh;
        bodyDensity = 1.0994921 - (0.0009929 * s3) + (0.0000023 * s3 * s3) - (0.0001392 * age);
        if (bodyDensity > 0.9 && bodyDensity < 1.2) {
            bodyFatPercentage = (495 / bodyDensity) - 450;
            bodyFatMethod = 'Jackson-Pollock 3 pliegues (Siri)';
        }
    } else if (isMale && waist && neck && heightCm && waist > neck) {
        const denom = 1.0324 - 0.19077 * Math.log10(waist - neck) + 0.15456 * Math.log10(heightCm);
        if (denom > 0) {
            bodyDensity = denom;
            bodyFatPercentage = (495 / denom) - 450;
            bodyFatMethod = 'Fórmula Marina EE.UU. (U.S. Navy)';
        }
    } else if (isFemale && waist && hip && neck && heightCm && (waist + hip) > neck) {
        const denom = 1.29579 - 0.35004 * Math.log10(waist + hip - neck) + 0.22100 * Math.log10(heightCm);
        if (denom > 0) {
            bodyDensity = denom;
            bodyFatPercentage = (495 / denom) - 450;
            bodyFatMethod = 'Fórmula Marina EE.UU. (U.S. Navy)';
        }
    }

    if (bodyFatPercentage !== null && Number.isFinite(bodyFatPercentage)) {
        bodyFatPercentage = round(Math.max(2, Math.min(65, bodyFatPercentage)), 2);
        bodyDensity = round(bodyDensity, 4);
    } else {
        bodyFatPercentage = null;
        bodyDensity = null;
        bodyFatMethod = null;
    }

    // 6. Masa grasa y masa magra
    let fatMassKg = null;
    let leanMassKg = null;
    if (weight && bodyFatPercentage !== null) {
        fatMassKg = round(weight * (bodyFatPercentage / 100), 2);
        leanMassKg = round(weight - fatMassKg, 2);
    }

    // 7. TMB (Mifflin-St Jeor) y TDEE
    let bmrKcal = null;
    let tdeeKcal = null;
    if (weight && heightCm && age !== null && (isMale || isFemale)) {
        const rawBmr = (10 * weight) + (6.25 * heightCm) - (5 * age) + (isMale ? 5 : -161);
        bmrKcal = Math.round(rawBmr);
        const customMult = toNum(meta.activityMultiplier);
        const mult = customMult || ACTIVITY_MULTIPLIERS[expLevel] || 1.375;
        tdeeKcal = Math.round(rawBmr * mult);
    }

    return {
        bmi,
        bmi_category: bmiCategory,
        waist_hip_ratio: waistHipRatio,
        waist_hip_risk: waistHipRisk,
        waist_height_ratio: waistHeightRatio,
        skinfolds_sum_mm: skinfoldsSumMm,
        body_density: bodyDensity,
        body_fat_percentage: bodyFatPercentage,
        body_fat_method: bodyFatMethod,
        fat_mass_kg: fatMassKg,
        lean_mass_kg: leanMassKg,
        bmr_kcal: bmrKcal,
        tdee_kcal: tdeeKcal
    };
};

module.exports = {
    toNum,
    toNonNegNum,
    round,
    calculateAge,
    getBmiCategory,
    getWhRisk,
    calculateAnthropometry
};
