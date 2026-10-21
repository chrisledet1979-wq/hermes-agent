"""WAL-backed plugin databases must restore as consistent, standalone files."""
import sqlite3
import zipfile
from pathlib import Path
import pytest
from hermes_cli.backup import _iter_backup_files,_write_zip_entries


@pytest.mark.parametrize('extension',['.db','.sqlite','.sqlite3'])
def test_plugin_database_backup_is_wal_safe(tmp_path,extension):
    home=tmp_path/'profile';home.mkdir()
    plugin=home/'plugins/continuity';plugin.mkdir(parents=True)
    (plugin/'plugin.yaml').write_text('name: continuity\nversion: 0.2.0\ndescription: restore test\n')
    (plugin/'__init__.py').write_text('RESTORABLE=True\n')
    database=home/('history'+extension)
    writer=sqlite3.connect(database)
    try:
        writer.execute('PRAGMA journal_mode=WAL')
        writer.execute('CREATE TABLE facts(value TEXT)')
        writer.execute("INSERT INTO facts VALUES('committed in WAL')");writer.commit()
        archive=tmp_path/'memory.zip'
        files=list(_iter_backup_files(home,archive))
        assert all(not str(rel).endswith(('-wal','-shm','-journal')) for _,rel in files)
        failures=[]
        with zipfile.ZipFile(archive,'w') as zf:
            _write_zip_entries(zf,files,archive,on_db_failure=lambda p:failures.append(p),
                               on_error=lambda p,e:failures.append(p),on_progress=lambda i:None,track_bytes=True)
        assert not failures
        restored=tmp_path/'restored'
        with zipfile.ZipFile(archive) as zf:zf.extractall(restored)
        with sqlite3.connect(restored/database.name) as db:
            assert db.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
            assert db.execute('SELECT value FROM facts').fetchone()[0]=='committed in WAL'
        assert (restored/'plugins/continuity/__init__.py').read_text()=='RESTORABLE=True\n'
    finally:writer.close()


@pytest.mark.parametrize('extension',['.sqlite','.sqlite3'])
def test_restore_updates_existing_sqlite_connections(tmp_path,extension):
    from hermes_cli.backup import _restore_snapshot_entry
    source=tmp_path/('snapshot'+extension)
    target=tmp_path/('live'+extension)
    with sqlite3.connect(source) as db:
        db.execute('CREATE TABLE facts(value TEXT)')
        db.execute("INSERT INTO facts VALUES('restored')")
    live=sqlite3.connect(target)
    try:
        live.execute('CREATE TABLE facts(value TEXT)')
        live.execute("INSERT INTO facts VALUES('old')");live.commit()
        assert _restore_snapshot_entry(target.name,source,target)
        assert live.execute('SELECT value FROM facts').fetchone()[0]=='restored'
    finally:live.close()
