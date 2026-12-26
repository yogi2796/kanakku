import React from 'react';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { LeftWidget } from './LeftWidget';
import { leftWidgetData } from './data';

export async function widgetTaskHandler(props: WidgetTaskHandlerProps): Promise<void> {
  if (props.widgetInfo.widgetName !== 'LeftThisMonth') return;
  if (props.widgetAction === 'WIDGET_DELETED') return;
  props.renderWidget(<LeftWidget data={leftWidgetData()} />);
}
