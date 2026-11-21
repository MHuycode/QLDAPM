import fs from 'node:fs/promises';
import path from 'node:path';

// Export schema and actual stored columns; generated columns are restored by MySQL.
export async function backupDatabase(conn,database,tables) {
  const folder=path.resolve('backups');await fs.mkdir(folder,{recursive:true});
  const destination=path.join(folder,`${database}-${new Date().toISOString().replace(/[:.]/g,'-')}.sql`);
  const lines=['-- KTX Connect backup','SET NAMES utf8mb4;','SET FOREIGN_KEY_CHECKS=0;'];
  for(const table of tables) {
    if(!/^[a-zA-Z0-9_]+$/.test(table))throw Error('Tên bảng sao lưu không hợp lệ.');
    const [ddl]=await conn.query('SHOW CREATE TABLE `'+table+'`');
    lines.push('DROP TABLE IF EXISTS `'+table+'`;',Object.values(ddl[0])[1]+';');
    const [columns]=await conn.query('SHOW COLUMNS FROM `'+table+'`');
    const names=columns.filter(c=>!/(?:VIRTUAL|STORED) GENERATED/i.test(c.Extra)).map(c=>c.Field);
    const quoted=names.map(n=>'`'+n+'`').join(',');
    const [rows]=await conn.query('SELECT '+quoted+' FROM `'+table+'`');
    for(const row of rows)lines.push('INSERT INTO `'+table+'` ('+quoted+') VALUES ('+names.map(n=>conn.escape(row[n])).join(',')+');');
  }
  lines.push('SET FOREIGN_KEY_CHECKS=1;');
  await fs.writeFile(destination,lines.join('\n')+'\n',{encoding:'utf8',flag:'wx'});
  return destination;
}
