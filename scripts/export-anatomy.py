"""Extract the skeletal meshes from the licensed Z-Anatomy Blender template.

Run with Blender --background --factory-startup --disable-autoexec SOURCE.blend
--python scripts/export-anatomy.py. See public/models/ATTRIBUTION.md.
"""
import bpy
import bmesh
import json
import os
from mathutils import Vector

output = os.path.join(os.getcwd(), 'public', 'models')
os.makedirs(output, exist_ok=True)
source = bpy.data.collections['1: Skeletal system']
meshes = [obj for obj in source.all_objects if obj.type == 'MESH' and any(
    slot.material and slot.material.name.startswith(('Bone', 'Cartilage', 'Teeth', 'Suture', 'Dentine'))
    for slot in obj.material_slots
)]

def material(name, color, roughness):
    result = bpy.data.materials.new(name)
    result.use_nodes = True
    shader = next(node for node in result.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = color
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = 0
    return result

bone = material('Anatomical bone - ivory', (.63, .55, .41, 1), .73)
cartilage = material('Anatomical cartilage', (.44, .54, .50, 1), .6)
tooth = material('Natural enamel', (.77, .73, .61, 1), .4)
suture = material('Cranial sutures', (.37, .31, .23, 1), .85)
export_scene = bpy.data.scenes.new('Synovia - anatomical skeleton')
bpy.context.window.scene = export_scene

metadata = []
for source_object in meshes:
    copied = source_object.copy()
    copied.data = source_object.data.copy()
    copied.parent = None
    copied.matrix_world = source_object.matrix_world.copy()
    export_scene.collection.objects.link(copied)
    copied.hide_viewport = False
    copied.hide_render = False
    copied.hide_set(False)
    for modifier in list(copied.modifiers):
        if modifier.type == 'SUBSURF':
            modifier.levels = min(modifier.levels, 1)
            modifier.render_levels = min(modifier.render_levels, 1)
    for slot in copied.material_slots:
        name = slot.material.name if slot.material else ''
        slot.material = cartilage if name.startswith('Cartilage') else tooth if name.startswith(('Teeth','Dentine')) else suture if name.startswith('Suture') else bone
    for polygon in copied.data.polygons:
        polygon.use_smooth = True
    bounds = [copied.matrix_world @ Vector(corner) for corner in copied.bound_box]
    minimum = [min(point[axis] for point in bounds) for axis in range(3)]
    maximum = [max(point[axis] for point in bounds) for axis in range(3)]
    metadata.append({'name':source_object.name,'vertices':len(copied.data.vertices),'min':minimum,'max':maximum})

export_scene['attribution'] = 'Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0; BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan'
export_scene['adaptations'] = 'Skeletal system extracted; materials unified; smooth shading; web GLB conversion.'
# Apply evaluated cartilage surfaces before combining meshes to reduce web draw calls.
bpy.context.view_layer.update()
graph = bpy.context.evaluated_depsgraph_get()
export_objects = list(export_scene.objects)
for obj in export_objects:
    if obj.modifiers:
        evaluated_mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(graph), depsgraph=graph)
        obj.modifiers.clear()
        obj.data = evaluated_mesh
    obj.select_set(True)
bpy.context.view_layer.objects.active = export_objects[0]
bpy.ops.object.join()
bpy.context.object.name = 'Adult anatomical skeleton'
bpy.context.object.data.validate(clean_customdata=False)
joined_mesh = bpy.context.object.data
# Mirrored source bones need consistent outward normals after joining transforms.
surface = bmesh.new()
surface.from_mesh(joined_mesh)
bmesh.ops.recalc_face_normals(surface, faces=list(surface.faces))
surface.to_mesh(joined_mesh)
surface.free()
if joined_mesh.has_custom_normals:
    joined_mesh.normals_split_custom_set([(0.0, 0.0, 0.0)] * len(joined_mesh.loops))
for polygon in joined_mesh.polygons:
    polygon.use_smooth = True
joined_mesh.update()
from io_scene_gltf2 import get_format_items
formats = [item[0] for item in get_format_items(export_scene, bpy.context)]
assert 'GLB' in formats
bpy.ops.export_scene.gltf(filepath=os.path.join(output,'human-skeleton.glb'), export_format='GLB', use_active_scene=True, export_animations=False, export_cameras=False, export_lights=False, export_apply=True, export_extras=True, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6, export_draco_position_quantization=16)
with open(os.path.join(output, 'skeleton-metadata.json'),'w') as handle:
    json.dump(metadata, handle, indent=2)
print('EXPORTED_MESHES',len(meshes))
print('EXPORTED_VERTICES',sum(item['vertices'] for item in metadata))
print('ANCHOR_CANDIDATES',json.dumps([item for item in metadata if any(term in item['name'] for term in ['Atlas','Axis','Humerus','Radius','Trapezium','Navicular','Femur','Hip bone'])]))
