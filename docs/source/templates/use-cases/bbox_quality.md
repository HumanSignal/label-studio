---
title: Object Detection with Bounding Boxes for Quality Control
type: templates
hide_menu: true
category: Computer Vision
cat: computer-vision
order: 1103
meta_description: Template for using Label Studio to perform object detection with rectangular bounding boxes for quality control.
---

![Screenshot of labeling interface](/images/templates-misc/quality-control.png)

Object Detection with Bounding Boxes labeled data is crucial for AI applications in quality control, as it enables models to accurately identify and locate defects or anomalies in products during manufacturing processes. By utilizing this labeled data, AI can perform tasks such as detecting flaws in materials, ensuring compliance with quality standards, and enhancing overall production efficiency.

One of the biggest challenges in this domain is the time-intensive nature of manually labeling vast amounts of image data, which can often lead to inconsistencies and errors, especially when domain expertise is required to identify subtle defects. Label Studio effectively addresses these challenges through its innovative hybrid approach that combines AI-assisted pre-labeling with human expert validation. This not only speeds up the labeling process but also ensures high accuracy by allowing specialized annotators to review and refine labels. Additionally, the platform offers customizable templates and collaboration tools that streamline workflow, making it easy for teams to scale their operations while maintaining precision, ultimately leading to improved model performance and a marked reduction in labeling time.

## Labeling configuration

```html
<View>
  <Image name="image" value="$image"/>
  <RectangleLabels name="label" toName="image">
    <Label value="Defect" background="red"/>
    <Label value="Wear" background="orange"/>
    <Label value="Contamination" background="yellow"/>
    <Label value="Scratch" background="blue"/>
    <Label value="Crack" background="purple"/>
  </RectangleLabels>
</View>
```

This labeling configuration includes rectangular bounding boxes to capture different types of quality control issues in the images. Use the labels to mark defects, wear, contaminations, scratches, or cracks found in the product images.