---
title: Semantic Segmentation with Polygons for Medical Image Analysis
type: templates
hide_menu: true
category: Computer Vision
cat: computer-vision
order: 1103
meta_description: Template for using Label Studio to perform semantic segmentation with polygons.
---

![Screenshot of labeling interface](/images/templates-misc/polygon-medical.png)

Semantic segmentation with polygons in medical image analysis is essential for accurately identifying and delineating anatomical structures in complex images, such as tumors or organs, which directly impacts diagnostics and treatment planning. The AI model harnesses this data to automate the interpretation of medical images, enhancing both clinician efficiency and accuracy in patient care.

However, this process is often hampered by challenges such as time-intensive manual labeling, inconsistency across different annotators, and the necessity for specialized domain expertise. Label Studio tackles these obstacles through its AI-assisted pre-labeling capabilities, which significantly reduce the initial workload for teams by providing bounding boxes and suggested segmentation based on existing data. Combined with expert validation workflows, collaboration tools for annotator feedback, and highly customizable templates tailored for medical imaging, Label Studio ensures high quality and consistent labeled data, ultimately leading to improved model performance, reduced labeling time, and scalable workflows that adapt to the unique demands of the medical field.

## Labeling configuration

```html
<View>
  <Header value="Select tissue type and delineate the region on the medical image to start"/>
  <Image name="image" value="$image" zoom="true"/>
  <PolygonLabels name="label" toName="image"
                 strokeWidth="3" pointSize="small"
                 opacity="0.9">
    <Label value="Tumor" background="red"/>
    <Label value="Healthy Tissue" background="green"/>
    <Label value="Edema" background="yellow"/>
    <Label value="Necrosis" background="purple"/>
  </PolygonLabels>
</View>
```

This configuration allows annotators to select a tissue type and accurately delineate its boundaries directly on the medical image, enabling precise semantic segmentation of different anatomical and pathological regions.

All labeling configurations must be wrapped in <a href="https://labelstud.io/tags/view">View</a> tags.

You can add a <a href="https://labelstud.io/tags/header">header</a> to provide instructions to the annotator:

```xml
<Header value="Select tissue type and delineate the region on the medical image to start"/>
```

Use the <a href="https://labelstud.io/tags/image">Image</a> object tag to specify the medical imaging data and allow annotators to zoom the image:

```xml
<Image name="image" value="$image" zoom="true"/>
```

Use the <a href="https://labelstud.io/tags/polygonlabels">PolygonLabels</a> control tag to allow annotators to delineate polygonal regions corresponding to specific tissue types or pathological areas.

```xml
<PolygonLabels name="label" toName="image"
               strokeWidth="3" pointSize="small"
               opacity="0.9">
  <Label value="Tumor" background="red"/>
  <Label value="Healthy Tissue" background="green"/>
  <Label value="Edema" background="yellow"/>
  <Label value="Necrosis" background="purple"/>
</PolygonLabels>
```

Annotators can control the opacity of the polygons using the <code>opacity</code> argument, and the styling of the polygon tool using the <code>pointSize</code> and <code>strokeWidth</code> arguments. Use the <code>background</code> argument with the <a href="https://labelstud.io/tags/label">Label</a> control tag to assign distinct colors for each tissue or pathology label.

