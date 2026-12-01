import { forwardRef } from 'react';
import { Platform, TextInput as NativeTextInput } from 'react-native';

const AppTextInput = forwardRef(function AppTextInput(
  { style, underlineColorAndroid, ...props },
  ref,
) {
  return (
    <NativeTextInput
      {...props}
      ref={ref}
      underlineColorAndroid={underlineColorAndroid ?? 'transparent'}
      style={[style, Platform.OS === 'web' && { outlineStyle: 'none' }]}
    />
  );
});

export default AppTextInput;
