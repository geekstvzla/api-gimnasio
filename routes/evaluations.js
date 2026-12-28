const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const evaluationsModel = require('../models/evaluations.js');
const mail = require('../models/emails.js');

const formatEvalDateForEmail = (rawDate, langId = 'esp') => {
    if (!rawDate) return '';
    const parts = String(rawDate).slice(0, 10).split('-');
    if (parts.length !== 3) return String(rawDate);
    const isEn = String(langId || '').toLowerCase().startsWith('en') || String(langId) === '2';
    const monthsEs = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    const monthsEn = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const day = parseInt(parts[2], 10);
    const monthIdx = parseInt(parts[1], 10) - 1;
    const year = parts[0];
    if (isEn) {
        return `${monthsEn[monthIdx] || parts[1]} ${day}, ${year}`;
    }
    return `${day} de ${monthsEs[monthIdx] || parts[1]} de ${year}`;
};

const PRIVATE_ROOT = path.resolve(__dirname, '..', 'private_uploads', 'evaluations');

const ensureDir = (dirPath) => {
    if (!fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
    }
};

const safeUnlink = (relPath) => {
    if (!relPath) return;
    try {
        const full = path.resolve(PRIVATE_ROOT, relPath);
        if (full.startsWith(PRIVATE_ROOT) && fs.existsSync(full)) {
            fs.unlinkSync(full);
        }
    } catch (e) {
        console.warn('No se pudo eliminar archivo previo:', e.message);
    }
};

const getRequesterId = (req) => {
    return (
        req.headers['x-user-id'] ||
        req.body?.requesterId ||
        req.query?.requesterId ||
        ''
    );
};

const getGymIdentifier = (req) => {
    return (
        req.body?.gymId ||
        req.query?.gymId ||
        req.body?.gymSlug ||
        req.query?.gymSlug ||
        1
    );
};

const saveProgressPhoto = async (fileObj, gymId, targetLocalUserId, slot) => {
    if (!fileObj) return null;
    const allowedMime = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const mime = String(fileObj.mimetype || '').toLowerCase();
    if (!allowedMime.includes(mime)) {
        throw new Error(`Formato no soportado para foto (${slot}). Usa JPG, PNG o WEBP.`);
    }

    const folderRel = path.join(`gym_${gymId}`, `user_${targetLocalUserId}`, 'photos');
    const folderAbs = path.join(PRIVATE_ROOT, folderRel);
    ensureDir(folderAbs);

    const token = crypto.randomBytes(6).toString('hex');
    const ext = mime.includes('png') ? '.png' : (mime.includes('webp') ? '.webp' : '.jpg');
    const fileName = `${slot}_${Date.now()}_${token}${ext}`;
    const absPath = path.join(folderAbs, fileName);

    try {
        // Optimizar tamaño con Jimp si es JPG/PNG
        if (ext === '.jpg' || ext === '.png') {
            const { Jimp } = require('jimp');
            const img = await Jimp.read(fileObj.data);
            if (img.width > 1280 || img.height > 1280) {
                img.scaleToFit({ w: 1280, h: 1280 });
            }
            await img.write(absPath);
        } else {
            fs.writeFileSync(absPath, fileObj.data);
        }
    } catch (imgErr) {
        // Fallback seguro si Jimp no soporta el formato
        fs.writeFileSync(absPath, fileObj.data);
    }

    return path.join(folderRel, fileName).replace(/\\/g, '/');
};

const saveMedicalCertificate = async (fileObj, gymId, targetLocalUserId) => {
    if (!fileObj) return null;
    const allowedExt = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'];
    const origName = String(fileObj.name || 'certificado.pdf');
    const ext = path.extname(origName).toLowerCase() || '.pdf';
    if (!allowedExt.includes(ext)) {
        throw new Error('El certificado médico debe ser un archivo PDF o imagen (JPG, PNG, WEBP).');
    }

    const folderRel = path.join(`gym_${gymId}`, `user_${targetLocalUserId}`, 'certificates');
    const folderAbs = path.join(PRIVATE_ROOT, folderRel);
    ensureDir(folderAbs);

    const token = crypto.randomBytes(6).toString('hex');
    const fileName = `apto_medico_${Date.now()}_${token}${ext}`;
    const absPath = path.join(folderAbs, fileName);
    fs.writeFileSync(absPath, fileObj.data);

    return {
        relPath: path.join(folderRel, fileName).replace(/\\/g, '/'),
        originalName: origName.slice(0, 200)
    };
};

/**
 * GET /evaluations/catalogs
 * Catálogos multi-idioma de la ficha física (condiciones médicas, experiencia, objetivos, hábitos)
 */
router.get('/catalogs', async (req, res) => {
    try {
        const langId = req.query.langId || 'esp';
        const catalogs = await evaluationsModel.getEvaluationCatalogs(langId);
        return res.send({
            status: 'success',
            statusCode: 1,
            catalogs
        });
    } catch (err) {
        console.error('Error en GET /evaluations/catalogs:', err);
        return res.status(500).send({
            status: 'error',
            statusCode: 0,
            message: err.message || 'Error al cargar catálogos'
        });
    }
});

/**
 * GET /evaluations/trainers
 * Lista de entrenadores y administradores disponibles del gimnasio
 */
router.get('/trainers', async (req, res) => {
    try {
        const gymId = await evaluationsModel.resolveGymId(getGymIdentifier(req));
        const trainers = await evaluationsModel.getGymTrainers(gymId);
        return res.send({
            status: 'success',
            statusCode: 1,
            trainers
        });
    } catch (err) {
        console.error('Error en GET /evaluations/trainers:', err);
        return res.status(500).send({
            status: 'error',
            statusCode: 0,
            message: err.message || 'Error al consultar entrenadores del gimnasio'
        });
    }
});

/**
 * GET /evaluations/client/:targetUserId
 * Obtiene la ficha clínica (anamnesis), entrenadores asignados e historial completo de evaluaciones
 */
router.get('/client/:targetUserId', async (req, res) => {
    try {
        const gymId = await evaluationsModel.resolveGymId(getGymIdentifier(req));
        const requesterId = getRequesterId(req);
        const targetUserId = req.params.targetUserId;

        const access = await evaluationsModel.verifyAccess({
            requesterId,
            targetUserId,
            gymId,
            requireWrite: false
        });

        if (!access.allowed) {
            return res.status(access.status || 403).send({
                status: 'error',
                statusCode: 0,
                message: access.message
            });
        }

        const langId = req.query.langId || 'esp';
        const overview = await evaluationsModel.getClientOverview(access.target, gymId, langId);
        const catalogs = await evaluationsModel.getEvaluationCatalogs(langId);
        const gymTrainers = access.canEdit ? await evaluationsModel.getGymTrainers(gymId) : [];

        return res.send({
            status: 'success',
            statusCode: 1,
            data: overview,
            catalogs,
            gymTrainers,
            permissions: {
                canEdit: access.canEdit,
                isAdmin: access.isAdmin,
                isTrainer: access.isTrainer,
                isClientOnly: access.isClientOnly,
                isSelf: access.isSelf,
                requesterLocalUserId: Number(access.requester.user_id)
            }
        });
    } catch (err) {
        console.error('Error en GET /evaluations/client/:targetUserId:', err);
        return res.status(500).send({
            status: 'error',
            statusCode: 0,
            message: err.message || 'Error al cargar la ficha física'
        });
    }
});

/**
 * POST /evaluations/client/:targetUserId/health-profile
 * Guarda o actualiza la anamnesis médica, hábitos, apto médico (con certificado opcional) y entrenadores a cargo
 */
router.post('/client/:targetUserId/health-profile', async (req, res) => {
    try {
        const gymId = await evaluationsModel.resolveGymId(getGymIdentifier(req));
        const requesterId = getRequesterId(req);
        const targetUserId = req.params.targetUserId;

        const access = await evaluationsModel.verifyAccess({
            requesterId,
            targetUserId,
            gymId,
            requireWrite: true
        });

        if (!access.allowed) {
            return res.status(access.status || 403).send({
                status: 'error',
                statusCode: 0,
                message: access.message
            });
        }

        const payload = req.body || {};
        const removeCertificate = payload.removeCertificate === true || payload.removeCertificate === 'true';

        let savedCert = null;
        if (req.files && req.files.medicalCertificate) {
            savedCert = await saveMedicalCertificate(
                req.files.medicalCertificate,
                gymId,
                access.target.user_id
            );
        }

        const prevCertFile = await evaluationsModel.upsertHealthProfile({
            targetUser: access.target,
            gymId,
            requesterLocalId: access.requester.user_id,
            data: payload,
            certificateFile: savedCert ? savedCert.relPath : null,
            certificateOriginalName: savedCert ? savedCert.originalName : null,
            removeCertificate
        });

        if (prevCertFile && (removeCertificate || savedCert)) {
            safeUnlink(prevCertFile);
        }

        const langId = payload.langId || req.query.langId || 'esp';
        const overview = await evaluationsModel.getClientOverview(access.target, gymId, langId);
        return res.send({
            status: 'success',
            statusCode: 1,
            message: 'Ficha médica y anamnesis guardada correctamente.',
            data: overview
        });
    } catch (err) {
        console.error('Error en POST /health-profile:', err);
        return res.status(500).send({
            status: 'error',
            statusCode: 0,
            message: err.message || 'Error al guardar la ficha médica'
        });
    }
});

/**
 * POST /evaluations/client/:targetUserId/evaluations
 * Crea una nueva evaluación antropométrica y física con cálculos automáticos y fotos opcionales
 */
router.post('/client/:targetUserId/evaluations', async (req, res) => {
    try {
        const gymId = await evaluationsModel.resolveGymId(getGymIdentifier(req));
        const requesterId = getRequesterId(req);
        const targetUserId = req.params.targetUserId;

        const access = await evaluationsModel.verifyAccess({
            requesterId,
            targetUserId,
            gymId,
            requireWrite: true
        });

        if (!access.allowed) {
            return res.status(access.status || 403).send({
                status: 'error',
                statusCode: 0,
                message: access.message
            });
        }

        const photos = {};
        if (req.files?.photoFront) {
            photos.photoFront = await saveProgressPhoto(req.files.photoFront, gymId, access.target.user_id, 'front');
        }
        if (req.files?.photoSide) {
            photos.photoSide = await saveProgressPhoto(req.files.photoSide, gymId, access.target.user_id, 'side');
        }
        if (req.files?.photoBack) {
            photos.photoBack = await saveProgressPhoto(req.files.photoBack, gymId, access.target.user_id, 'back');
        }

        const evaluationId = await evaluationsModel.createEvaluation({
            targetUser: access.target,
            gymId,
            requesterLocalId: access.requester.user_id,
            payload: req.body || {},
            photos
        });

        const langId = req.body?.langId || req.query?.langId || 'esp';
        const overview = await evaluationsModel.getClientOverview(access.target, gymId, langId);

        // Enviar notificación por correo al cliente a nombre del gimnasio asociado (no bloqueante)
        const clientEmail = (access.target.email || '').trim();
        let emailNotificationQueued = false;
        if (clientEmail && clientEmail.includes('@')) {
            emailNotificationQueued = true;
            (async () => {
                try {
                    const gymInfo = await mail.getGymInfoForEmail(gymId);
                    const gymName = gymInfo?.gymName || 'Gimnasio';
                    const gymSlug = gymInfo?.gymSlug || String(req.body?.gymSlug || req.query?.gymSlug || '').trim();
                    const appBaseUrl = process.env.APP_URL
                        ? (process.env.APP_URL.includes('localhost')
                            ? `${process.env.APP_URL}:${process.env.APP_PORT || 5173}`
                            : process.env.APP_URL)
                        : 'http://localhost:5173';
                    const portalUrl = gymSlug ? `${appBaseUrl}/${gymSlug}/dashboard` : appBaseUrl;

                    const createdEval = (overview.evaluations || []).find(e => Number(e.evaluationId) === Number(evaluationId)) || (overview.evaluations || [])[0];
                    const trainersText = (createdEval?.trainersInCharge || []).map(t => t.name).join(', ')
                        || (overview.assignedTrainers || []).map(t => t.name).join(', ');
                    const firstNameOnly = (access.target.first_name || '').trim() || overview.client?.fullName || '';

                    await mail.newPhysicalEvaluation({
                        email: clientEmail,
                        langId: langId,
                        gymId: gymId,
                        gymSlug: gymSlug,
                        gymName: gymName,
                        gymPrimaryColor: gymInfo?.gymPrimaryColor || '#2563eb',
                        userName: firstNameOnly,
                        evaluationDateFormatted: formatEvalDateForEmail(createdEval?.evaluationDate, langId),
                        evaluatedByName: createdEval?.createdByName || '',
                        trainersInChargeText: trainersText,
                        goalNotes: createdEval?.goalNotes || '',
                        portalUrl: portalUrl
                    });
                } catch (mailErr) {
                    console.error('Error enviando correo de nueva evaluación física:', mailErr.message || mailErr);
                }
            })();
        }

        return res.send({
            status: 'success',
            statusCode: 1,
            message: emailNotificationQueued
                ? 'Evaluación física registrada correctamente. Se ha enviado una notificación por correo al cliente.'
                : 'Evaluación física registrada correctamente.',
            evaluationId,
            emailNotificationQueued,
            data: overview
        });
    } catch (err) {
        console.error('Error en POST /evaluations:', err);
        return res.status(500).send({
            status: 'error',
            statusCode: 0,
            message: err.message || 'Error al registrar la evaluación física'
        });
    }
});

/**
 * POST /evaluations/client/:targetUserId/evaluations/:evaluationId
 * Actualiza una evaluación física existente (recalcula fórmulas y registra updated_by_user_id)
 */
router.post('/client/:targetUserId/evaluations/:evaluationId', async (req, res) => {
    try {
        const gymId = await evaluationsModel.resolveGymId(getGymIdentifier(req));
        const requesterId = getRequesterId(req);
        const targetUserId = req.params.targetUserId;
        const evaluationId = Number(req.params.evaluationId);

        const access = await evaluationsModel.verifyAccess({
            requesterId,
            targetUserId,
            gymId,
            requireWrite: true
        });

        if (!access.allowed) {
            return res.status(access.status || 403).send({
                status: 'error',
                statusCode: 0,
                message: access.message
            });
        }

        const payload = req.body || {};
        const removePhotos = {
            front: payload.removePhotoFront === true || payload.removePhotoFront === 'true',
            side: payload.removePhotoSide === true || payload.removePhotoSide === 'true',
            back: payload.removePhotoBack === true || payload.removePhotoBack === 'true'
        };

        const photos = {};
        if (req.files?.photoFront) {
            photos.photoFront = await saveProgressPhoto(req.files.photoFront, gymId, access.target.user_id, 'front');
        }
        if (req.files?.photoSide) {
            photos.photoSide = await saveProgressPhoto(req.files.photoSide, gymId, access.target.user_id, 'side');
        }
        if (req.files?.photoBack) {
            photos.photoBack = await saveProgressPhoto(req.files.photoBack, gymId, access.target.user_id, 'back');
        }

        const prev = await evaluationsModel.updateEvaluation({
            evaluationId,
            targetUser: access.target,
            gymId,
            requesterLocalId: access.requester.user_id,
            payload,
            photos,
            removePhotos
        });

        if (prev.photo_front && (removePhotos.front || photos.photoFront)) safeUnlink(prev.photo_front);
        if (prev.photo_side && (removePhotos.side || photos.photoSide)) safeUnlink(prev.photo_side);
        if (prev.photo_back && (removePhotos.back || photos.photoBack)) safeUnlink(prev.photo_back);

        const langId = payload.langId || req.query?.langId || 'esp';
        const overview = await evaluationsModel.getClientOverview(access.target, gymId, langId);
        return res.send({
            status: 'success',
            statusCode: 1,
            message: 'Evaluación física actualizada correctamente.',
            data: overview
        });
    } catch (err) {
        console.error('Error en POST /evaluations/:evaluationId:', err);
        return res.status(500).send({
            status: 'error',
            statusCode: 0,
            message: err.message || 'Error al actualizar la evaluación física'
        });
    }
});

/**
 * DELETE /evaluations/client/:targetUserId/evaluations/:evaluationId
 */
router.delete('/client/:targetUserId/evaluations/:evaluationId', async (req, res) => {
    try {
        const gymId = await evaluationsModel.resolveGymId(getGymIdentifier(req));
        const requesterId = getRequesterId(req);
        const targetUserId = req.params.targetUserId;
        const evaluationId = Number(req.params.evaluationId);

        const access = await evaluationsModel.verifyAccess({
            requesterId,
            targetUserId,
            gymId,
            requireWrite: true
        });

        if (!access.allowed) {
            return res.status(access.status || 403).send({
                status: 'error',
                statusCode: 0,
                message: access.message
            });
        }

        const deleted = await evaluationsModel.deleteEvaluation({
            evaluationId,
            targetUser: access.target,
            gymId
        });

        safeUnlink(deleted.photo_front);
        safeUnlink(deleted.photo_side);
        safeUnlink(deleted.photo_back);

        const langId = req.query?.langId || 'esp';
        const overview = await evaluationsModel.getClientOverview(access.target, gymId, langId);
        return res.send({
            status: 'success',
            statusCode: 1,
            message: 'Evaluación eliminada correctamente.',
            data: overview
        });
    } catch (err) {
        console.error('Error en DELETE /evaluations/:evaluationId:', err);
        return res.status(500).send({
            status: 'error',
            statusCode: 0,
            message: err.message || 'Error al eliminar la evaluación'
        });
    }
});

/**
 * GET /evaluations/file
 * Endpoint protegido para visualizar fotos de progreso y descargar certificados médicos
 */
router.get('/file', async (req, res) => {
    try {
        const gymId = await evaluationsModel.resolveGymId(getGymIdentifier(req));
        const requesterId = getRequesterId(req);
        const targetUserId = req.query.targetUserId;
        const relFile = String(req.query.file || '').trim();

        if (!relFile || !targetUserId) {
            return res.status(400).send({ status: 'error', message: 'Parámetros incompletos' });
        }

        const access = await evaluationsModel.verifyAccess({
            requesterId,
            targetUserId,
            gymId,
            requireWrite: false
        });

        if (!access.allowed) {
            return res.status(access.status || 403).send({
                status: 'error',
                message: access.message
            });
        }

        const expectedPrefix = `gym_${gymId}/user_${access.target.user_id}/`;
        const normalizedRel = relFile.replace(/\\/g, '/').replace(/^\/+/, '');
        if (!normalizedRel.startsWith(expectedPrefix)) {
            return res.status(403).send({ status: 'error', message: 'Archivo no pertenece a este usuario.' });
        }

        const fullPath = path.resolve(PRIVATE_ROOT, normalizedRel);
        if (!fullPath.startsWith(PRIVATE_ROOT) || !fs.existsSync(fullPath)) {
            return res.status(404).send({ status: 'error', message: 'Archivo no encontrado.' });
        }

        return res.sendFile(fullPath);
    } catch (err) {
        console.error('Error en GET /evaluations/file:', err);
        return res.status(500).send({ status: 'error', message: 'Error al acceder al archivo' });
    }
});

module.exports = router;
