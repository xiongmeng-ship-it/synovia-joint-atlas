# Human Skeleton Attribution

The anatomical skeleton in `human-skeleton.glb` is adapted from:

- **Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0**
  - Source: https://github.com/Z-Anatomy/Models-of-human-anatomy
  - Source archive: `Z-Anatomy.zip`, `Z-Anatomy/Startup.blend`
  - Anatomy and 3D work: Gauthier Kervyn; Blender tooling: Marcin Zielinski.
  - License: https://creativecommons.org/licenses/by-sa/4.0/
- **BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan**
  - Original model: Kousaku Okubo.
  - Source: https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html
  - Original license: https://creativecommons.org/licenses/by-sa/2.1/jp/

Adaptations for this website: the skeletal system was extracted from the source atlas, labels and other organ systems were omitted, materials were unified to natural ivory bone and muted cartilage, smooth shading was applied, meshes were consolidated into four material groups, and geometry was converted to Draco-compressed GLB with 16-bit position quantization. The adapted skeleton is shared under **CC BY-SA 4.0**. The procedural joint mechanisms are separately authored educational illustrations.

Mirrored mesh face normals were recalculated outward and imported custom normals reset for consistent lighting across both sides of the skeleton.

`skeleton-overview.glb` is a simplified, Draco-compressed preview derived from `human-skeleton.glb` with the same attribution and CC BY-SA 4.0 license. The full-detail model replaces it automatically.

The model includes anatomical surface geometry rather than a reconstruction of the user-provided reference image. It is an educational atlas, not a patient-specific medical model.
