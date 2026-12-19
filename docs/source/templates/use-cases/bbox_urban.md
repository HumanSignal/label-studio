---
title: Object Detection with Bounding Boxes for Urban Planning
type: templates
hide_menu: true
category: Computer Vision
cat: computer-vision
order: 1103
meta_description: Template for using Label Studio to perform object detection with rectangular bounding boxes for urban planning.
---

![Screenshot of labeling interface](/images/templates-misc/urban.png)

Object Detection with Bounding Boxes is critical for AI in urban planning as it enables accurate identification and localization of features such as buildings, roads, and green spaces within urban environments. This labeled data is essential for tasks like infrastructure monitoring, resource allocation, and urban development planning, allowing municipalities to leverage AI for smarter decision-making.

However, labeling urban planning datasets presents several challenges, including the time-intensive nature of annotating large volumes of imagery, inconsistency in labels due to varying annotator standards, and the requirement for domain expertise to accurately interpret urban features. Label Studio effectively tackles these issues with its hybrid AI-assisted pre-labeling that accelerates the initial labeling process, while expert validation ensures high-quality output through consistent oversight. Additionally, our collaboration tools and customizable templates streamline the labeling workflow, enabling teams to work more efficiently and scale their efforts without compromising accuracy. By integrating these features, Label Studio significantly improves model performance, reduces labeling time, and enhances expert efficiency, ultimately driving better urban planning outcomes.

## Labeling configuration

```html
<View>
  <Image name="image" value="$image"/>
  <RectangleLabels name="label" toName="image">
    <Label value="Residential Zone" background="green"/>
    <Label value="Commercial Area" background="blue"/>
    <Label value="Public Park" background="orange"/>
    <Label value="Industrial Site" background="purple"/>
    <Label value="Transportation Hub" background="red"/>
  </RectangleLabels>
</View>
```

This labeling configuration is wrapped in `<View>` tags. It includes an `<Image>` tag specifying the image to label, and `<RectangleLabels>` tag defines bounding boxes with labels tailored for urban planning, such as residential zones and commercial areas, each assigned distinct colors.

```xml
<Image name="image" value="$image"/>
```
Use the `<Image>` tag to specify the urban planning map or satellite photo image that you want to annotate.

```xml
<RectangleLabels name="label" toName="image">
  <Label value="Residential Zone" background="green"/>
  <Label value="Commercial Area" background="blue"/>
  <Label value="Public Park" background="orange"/>
  <Label value="Industrial Site" background="purple"/>
  <Label value="Transportation Hub" background="red"/>
</RectangleLabels>
```
Use the `<RectangleLabels>` tag to add labeled rectangular bounding boxes relevant to urban planning, such as residential and commercial areas. Each `<Label>` tag controls the label's displayed text and bounding box color.

```html
<View visibleWhen="region-selected">
  <Header value="Describe area"/>
  <TextArea name="answer" toName="image" editable="true" 
            perRegion="true" required="true" placeholder="Enter description here..."/>
  <Choices name="choices" toName="image" perRegion="true">
    <Choice value="Planned"/>
    <Choice value="Under Construction"/>
    <Choice value="Existing"/>
    <Choice value="Restricted"/>
  </Choices>
</View>
```
This snippet adds per-region conditional labeling for urban planning objects with bounding boxes. The `<View>` tag with `visibleWhen="region-selected"` makes the description prompt visible only when a bounded area is selected. The `<Header>` gives instructions. The `<TextArea>` allows annotators to enter descriptions specific to the selected area, and the `<Choices>` provide status categories such as Planned, Under Construction, Existing, or Restricted.