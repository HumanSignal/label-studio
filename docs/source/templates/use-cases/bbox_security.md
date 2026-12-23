---
title: Object Detection with Bounding Boxes for Security Systems
type: templates
hide_menu: true
category: Computer Vision
cat: computer-vision
order: 1103
meta_description: Template for using Label Studio to perform object detection with rectangular bounding boxes for security systems.
---

![Screenshot of labeling interface](/images/templates-misc/security.png)

Object Detection with Bounding Boxes is crucial for AI in security systems as it enables real-time identification and localization of potential threats, such as intruders or unauthorized vehicles. This capability is essential for automating surveillance processes and enhancing the accuracy of threat detection, allowing security personnel to respond swiftly and effectively.

However, the data labeling process for object detection is often fraught with challenges, including time-intensive annotation tasks that can lead to inconsistencies, as well as the need for domain expertise to accurately identify and classify objects within the visual context. Label Studio effectively addresses these issues with its innovative hybrid AI-assisted pre-labeling feature, which significantly accelerates the annotation process by generating initial bounding box suggestions. Furthermore, our platform empowers expert reviewers to validate and refine these labels, ensuring high-quality, consistent results. With robust collaboration tools and customizable labeling templates tailored to the security domain, Label Studio not only streamlines workflows but also enhances expert efficiency and scalability, ultimately improving model performance while reducing the time required for data preparation.

## Labeling configuration

```html
<View>
  <Image name="image" value="$image"/>
  <RectangleLabels name="label" toName="image">
    <Label value="Intruder" background="red"/>
    <Label value="Suspicious Object" background="orange"/>
    <Label value="Authorized Personnel" background="green"/>
    <Label value="Security Vehicle" background="blue"/>
    <Label value="Restricted Area" background="purple"/>
  </RectangleLabels>
</View>
```

This configuration is wrapped inside <a href="https://labelstud.io/tags/view">View</a> tags.

Use the <a href="https://labelstud.io/tags/image">Image</a> element to specify the surveillance footage or camera snapshot to annotate:

```xml
<Image name="image" value="$image"/>
```

Use the <a href="https://labelstud.io/tags/rectanglelabels">RectangleLabels</a> tag to define labels and attach rectangular bounding boxes to the security image data. Use <a href="https://labelstud.io/tags/label">Label</a> tags to control the color coding for different security categories:

```xml
<RectangleLabels name="label" toName="image">
  <Label value="Intruder" background="red"/>
  <Label value="Suspicious Object" background="orange"/>
  <Label value="Authorized Personnel" background="green"/>
  <Label value="Security Vehicle" background="blue"/>
  <Label value="Restricted Area" background="purple"/>
</RectangleLabels>
```

If you want to add further context to object detection tasks with bounding boxes, you can include <strong>per-region</strong> conditional labeling parameters in your configuration to gather extra insights.

For example, to prompt analysts to add comments about detected security anomalies, you can add the following snippet:

```html
<View visibleWhen="region-selected">
  <Header value="Describe the security concern" />
  <TextArea name="description" toName="image" editable="true"
            perRegion="true" required="true" />
  <Choices name="status" toName="image"
           perRegion="true">
    <Choice value="Clear"/>
    <Choice value="Potential Threat"/>
    <Choice value="Confirmed Threat"/>
  </Choices>
</View>
```

The <code>visibleWhen</code> attribute ensures that the description prompt appears only when a bounding box is selected.

Once an analyst selects a box, the <a href="https://labelstud.io/tags/header">Header</a> provides instructions for describing the detected item.

The <a href="https://labelstud.io/tags/textarea">TextArea</a> control allows entry of textual notes per selected region, specified via <code>perRegion="true"</code>. You may also add a <code>placeholder</code> attribute for suggested text prompts.

Additionally, use the <a href="https://labelstud.io/tags/choices">Choices</a> tag with <code>perRegion</code> enabled to capture status assessments related to the bounding box content.
