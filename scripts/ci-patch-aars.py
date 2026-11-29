import os
import zipfile
import tempfile
import shutil

count = 0
node_modules_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'node_modules')

if os.path.isdir(node_modules_dir):
    for root, dirs, files in os.walk(node_modules_dir):
        for f in files:
            if f.endswith('.aar'):
                aar_path = os.path.join(root, f)
                try:
                    with zipfile.ZipFile(aar_path, 'r') as zin:
                        meta_name = 'META-INF/com/android/build/gradle/aar-metadata.properties'
                        if meta_name in zin.namelist():
                            content = zin.read(meta_name).decode('utf-8', errors='ignore')
                            if 'minCompileSdk=37' in content:
                                print(f'Patching {f} to minCompileSdk=36...')
                                new_content = content.replace('minCompileSdk=37', 'minCompileSdk=36')
                                tmp_dir = tempfile.mkdtemp()
                                zin.extractall(tmp_dir)
                                with open(os.path.join(tmp_dir, meta_name), 'w', encoding='utf-8') as out:
                                    out.write(new_content)
                                tmp_zip = os.path.join(tempfile.gettempdir(), 'patched_' + f)
                                with zipfile.ZipFile(tmp_zip, 'w', zipfile.ZIP_DEFLATED) as zout:
                                    for zroot, zdirs, zfiles in os.walk(tmp_dir):
                                        for zf in zfiles:
                                            full_p = os.path.join(zroot, zf)
                                            rel_p = os.path.relpath(full_p, tmp_dir)
                                            zout.write(full_p, rel_p)
                                shutil.rmtree(tmp_dir)
                                shutil.move(tmp_zip, aar_path)
                                count += 1
                except Exception as e:
                    pass

print(f'ci-patch-aars: {count} AARs patched to minCompileSdk 36.')
