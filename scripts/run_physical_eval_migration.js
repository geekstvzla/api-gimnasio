const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mysql = require('mysql2/promise');

async function main() {
    const conn = await mysql.createConnection({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_DATABASE || 'gimnasio',
        multipleStatements: true
    });

    // Si user_health_profiles existe con el esquema anterior (sin experience_level_id) y está vacía, recrearla limpia
    const [hpCols] = await conn.query(
        `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_health_profiles'`
    );
    if (hpCols.length > 0 && !hpCols.some(c => c.COLUMN_NAME === 'experience_level_id')) {
        const [cnt] = await conn.query('SELECT COUNT(*) AS c FROM user_health_profiles');
        if (cnt[0].c === 0) {
            console.log('Replacing empty legacy user_health_profiles table with multi-language schema...');
            await conn.query('DROP TABLE user_health_profiles');
        }
    }

    const sqlPath = path.join(__dirname, 'create_physical_evaluations_tables.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    await conn.query(sql);

    const expectedTables = [
        'medical_conditions',
        'medical_conditions_lang',
        'experience_levels',
        'experience_levels_lang',
        'fitness_goals',
        'fitness_goals_lang',
        'habit_frequencies',
        'habit_frequencies_lang',
        'user_health_profiles',
        'user_health_medical_conditions',
        'gym_client_trainers',
        'physical_evaluations',
        'physical_evaluation_trainers'
    ];

    const [tables] = await conn.query(
        `SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (?) ORDER BY TABLE_NAME`,
        [expectedTables]
    );
    console.log('TABLES VERIFIED (' + tables.length + '/' + expectedTables.length + '):', tables.map(t => t.TABLE_NAME));

    for (const t of ['medical_conditions_lang', 'experience_levels_lang', 'fitness_goals_lang', 'habit_frequencies_lang']) {
        const [c] = await conn.query(`SELECT COUNT(*) AS cnt FROM \`${t}\``);
        console.log(`  - ${t}: ${c[0].cnt} translations`);
    }

    await conn.end();
}

main().catch(err => {
    console.error('Migration failed:', err);
    process.exit(1);
});
