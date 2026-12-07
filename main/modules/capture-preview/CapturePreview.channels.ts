enum CapturePreviewChannel {
  GetSourceThumbnail = "capture-preview:get-source-thumbnail",
  ListSources = "capture-preview:list-sources",
  PrepareDisplayMediaSource = "capture-preview:prepare-display-media-source",
  ReportFailure = "capture-preview:report-failure",
  RefreshRequested = "capture-preview:refresh-requested",
  StartNativePreview = "capture-preview:start-native-preview",
  StopNativePreview = "capture-preview:stop-native-preview",
  NativePreviewClosed = "capture-preview:native-preview-closed",
}

export { CapturePreviewChannel };
