"""Valide avec naga (le compilateur WGSL de Firefox) les nuanceurs relevés par tools/naga.mjs. Usage : python naga.py <dossier de .wgsl>"""
import sys, glob, os, collections
import wgpu, wgpu.backends.wgpu_native as wn
ad = wgpu.gpu.request_adapter_sync(power_preference='high-performance')
dev = ad.request_device_sync(required_features=[f for f in ad.features if f in ('float32-filterable', 'timestamp-query', 'bgra8unorm-storage', 'shader-f16', 'depth32float-stencil8', 'rg11b10ufloat-renderable', 'float32-blendable', 'dual-source-blending', 'texture-compression-bc')])
print('wgpu', wgpu.__version__, 'wgpu-native', wn.lib_version_info, ad.info['adapter_type'], ad.info['backend_type'])
bad = 0; seen = collections.Counter(); fs = sorted(glob.glob(os.path.join(sys.argv[1], '*.wgsl')))
for f in fs:
    try: dev.create_shader_module(code=open(f, encoding='utf8').read())
    except Exception as e:
        bad += 1; m = str(e); k = ' / '.join(l.strip() for l in m.splitlines() if l.strip())[:700]; seen[k] += 1
        if seen[k] == 1: print('REFUS', os.path.basename(f), k)
print(len(fs), 'modules,', bad, 'refusés'); sys.exit(bad > 0 or not fs)
