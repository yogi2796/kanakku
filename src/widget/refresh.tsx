import React from 'react';
import { requestWidgetUpdate } from 'react-native-android-widget';
import { LeftWidget } from './LeftWidget';
import { leftWidgetData } from './data';

// Asks Android to redraw the home screen widget with the latest numbers. Safe to call at any time.
export function refreshWidget(): void {
  requestWidgetUpdate({
    widgetName: 'LeftThisMonth',
    renderWidget: () => <LeftWidget data={leftWidgetData()} />,
  }).catch(() => {
    // no widget on the home screen, or the update could not be sent: nothing to do
  });
}
