package ru.ivt.subscriptiontracker.app.template;

import org.springframework.web.multipart.MultipartFile;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import java.io.IOException;
import java.util.Locale;

final class TemplateIcon {
    private TemplateIcon() {}

    static String validate(MultipartFile file) {
        if (file.isEmpty() || file.getSize() > 1024 * 1024) {
            throw new IllegalArgumentException("Выберите непустую иконку размером до 1 МБ");
        }
        try (var stream = file.getInputStream();
             var input = ImageIO.createImageInputStream(stream)) {
            var readers = ImageIO.getImageReaders(input);
            if (readers.hasNext()) {
                ImageReader reader = readers.next();
                try {
                    reader.setInput(input);
                    String format = reader.getFormatName().toLowerCase(Locale.ROOT);
                    if (format.equals("png") || format.equals("webp")) {
                        // Ограничиваем память при распаковке сильно сжатых изображений.
                        if ((long) reader.getWidth(0) * reader.getHeight(0) <= 16_777_216) {
                            reader.read(0);
                            return "image/" + format;
                        }
                    }
                } finally {
                    reader.dispose();
                }
            }
        } catch (IOException | RuntimeException e) {
            throw new IllegalArgumentException("Не удалось прочитать иконку", e);
        }
        throw new IllegalArgumentException("Нужна иконка PNG или WebP до 16 мегапикселей");
    }
}
